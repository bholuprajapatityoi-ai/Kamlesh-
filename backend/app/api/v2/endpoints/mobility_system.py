
import json
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.redis_client import redis_client
from app.database.connection import check_database_health
from app.database.session import get_db
from app.middleware.authentication import get_current_user_and_session
from app.middleware.rate_limit import rate_limiter
from app.models.device_notification import DeviceRegistration
from app.models.golu_v2 import (
    DiagnosticEvent,
    ExpenseRecord,
    KnowledgeDocument,
    StudySession,
    SyncCheckpoint,
    TravelPlan,
)
from app.models.memory import MemoryRecord
from app.schemas.golu_v2 import (
    DiagnosticCheckInput,
    DiagnosticReportResponse,
    MultiDeviceOverviewResponse,
    StudyAskRequest,
    StudyProgressUpdateRequest,
    StudySessionResponse,
    SyncCheckpointResponse,
    SyncPushRequest,
    TravelPlaceItem,
    TravelPlanRequest,
    TravelPlanResponse,
)
from app.security.sanitizer import ensure_owner, sanitize_text
from app.services.golu_v2_ai import (
    call_ai_text,
    search_nearby_places_osm,
)

router = APIRouter(
    tags=["Phase 20 — Learning, Mobility & System Intelligence (v2)"]
)


# ============================================================
# FEATURE 17: STUDY TUTOR MODE
# ============================================================

@router.post(
    "/study/explain",
    response_model=StudySessionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def explain_study_topic(
    payload: StudyAskRequest,
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    rate_limiter.check(
        f"v2_study:{user.id}",
        max_requests=25,
        window_seconds=60,
    )

    subject = sanitize_text(payload.subject, 100)
    topic = sanitize_text(payload.topic, 180)

    if not subject or not topic:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Subject and topic cannot be empty.",
        )

    language = sanitize_text(payload.language, 30) or "English"
    difficulty = (
        sanitize_text(payload.difficulty, 30) or "Intermediate"
    )

    explanation = await call_ai_text(
        system_prompt=(
            f"You are GOLU Study Tutor teaching Boss in "
            f"{language} ({difficulty} level). "
            "Teach step-by-step for deep conceptual understanding, "
            "not rote memorization. "
            "Include: 1) Core concept, "
            "2) Step-by-step intuition, "
            "3) Quick revision recap."
        ),
        user_prompt=(
            f"Subject: {subject}\n"
            f"Topic: {topic}"
        ),
        max_tokens=700,
    )

    questions = [
        f"Explain the core intuition behind {topic} in your own words.",
        f"Where is {topic} applied practically in {subject}?",
        f"What common mistake should you avoid when solving {topic} problems?",
    ]

    rec = StudySession(
        user_id=user.id,
        subject=subject,
        topic=topic,
        language=language,
        difficulty=difficulty,
        explanation=explanation,
        practice_questions_json=json.dumps(questions),
        mastery_pct=20,
    )

    db.add(rec)
    db.commit()
    db.refresh(rec)

    return StudySessionResponse(
        id=rec.id,
        subject=rec.subject,
        topic=rec.topic,
        language=rec.language,
        difficulty=rec.difficulty,
        explanation=rec.explanation,
        practice_questions=questions,
        mastery_pct=rec.mastery_pct,
        created_at=rec.created_at,
    )


@router.get(
    "/study/sessions",
    response_model=List[StudySessionResponse],
)
def list_study_sessions(
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    rows = (
        db.query(StudySession)
        .filter(StudySession.user_id == user.id)
        .order_by(StudySession.updated_at.desc())
        .limit(30)
        .all()
    )

    out: List[StudySessionResponse] = []

    for rec in rows:
        try:
            questions = json.loads(
                rec.practice_questions_json or "[]"
            )
            if not isinstance(questions, list):
                questions = []
        except (ValueError, TypeError):
            questions = []

        out.append(
            StudySessionResponse(
                id=rec.id,
                subject=rec.subject,
                topic=rec.topic,
                language=rec.language,
                difficulty=rec.difficulty,
                explanation=rec.explanation,
                practice_questions=[
                    str(question) for question in questions
                ],
                mastery_pct=rec.mastery_pct,
                created_at=rec.created_at,
            )
        )

    return out


@router.put(
    "/study/sessions/{session_id}/progress",
    response_model=StudySessionResponse,
)
def update_study_progress(
    session_id: str,
    payload: StudyProgressUpdateRequest,
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    rec = (
        db.query(StudySession)
        .filter(StudySession.id == session_id)
        .first()
    )

    if not rec:
        raise HTTPException(
            status_code=404,
            detail="Study session not found.",
        )

    ensure_owner(
        rec.user_id,
        user.id,
        "Study session not found.",
    )

    rec.mastery_pct = payload.mastery_pct

    db.commit()
    db.refresh(rec)

    try:
        questions = json.loads(
            rec.practice_questions_json or "[]"
        )
        if not isinstance(questions, list):
            questions = []
    except (ValueError, TypeError):
        questions = []

    return StudySessionResponse(
        id=rec.id,
        subject=rec.subject,
        topic=rec.topic,
        language=rec.language,
        difficulty=rec.difficulty,
        explanation=rec.explanation,
        practice_questions=[
            str(question) for question in questions
        ],
        mastery_pct=rec.mastery_pct,
        created_at=rec.created_at,
    )


# ============================================================
# FEATURE 18: TRAVEL INTELLIGENCE
# ============================================================

@router.post(
    "/travel/plan",
    response_model=TravelPlanResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_travel_plan(
    payload: TravelPlanRequest,
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    rate_limiter.check(
        f"v2_travel:{user.id}",
        max_requests=20,
        window_seconds=60,
    )

    origin = sanitize_text(payload.origin, 160)
    destination = sanitize_text(payload.destination, 160)

    if len(destination) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Destination must be at least 2 characters.",
        )

    if (
        payload.latitude is not None
        and not -90.0 <= payload.latitude <= 90.0
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid latitude.",
        )

    if (
        payload.longitude is not None
        and not -180.0 <= payload.longitude <= 180.0
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid longitude.",
        )

    interests = (
        sanitize_text(payload.interests, 120)
        or "food, landmarks, transit"
    )

    raw_places, notice = await search_nearby_places_osm(
        destination,
        payload.latitude,
        payload.longitude,
    )

    places = [
        TravelPlaceItem(**place)
        for place in raw_places
    ]

    route_summary = (
        f"Route guidance from {origin or 'your current area'} "
        f"to {destination}: "
        f"Found {len(places)} OpenStreetMap reference match(es)."
    )

    itinerary = (
        f"Interests: {interests}. "
        "Verify local transit & timings before departure."
    )

    settings = get_settings()

    if settings.online_ai_configured:
        itinerary = await call_ai_text(
            system_prompt=(
                "Create a concise practical travel checklist and day plan. "
                "Do NOT invent live flight/train prices, "
                "live traffic durations, or opening hours."
            ),
            user_prompt=(
                f"Origin: {origin or 'Current location'}\n"
                f"Destination: {destination}\n"
                f"Interests: {interests}\n"
                f"Verified map matches: {[place.name for place in places]}"
            ),
            max_tokens=420,
        )

    plan = TravelPlan(
        user_id=user.id,
        origin=origin,
        destination=destination,
        route_summary=route_summary,
        nearby_places_json=json.dumps(
            [place.model_dump() for place in places]
        ),
        itinerary_notes=itinerary,
    )

    db.add(plan)
    db.commit()
    db.refresh(plan)

    return TravelPlanResponse(
        id=plan.id,
        origin=plan.origin,
        destination=plan.destination,
        route_summary=plan.route_summary,
        nearby_places=places,
        itinerary_notes=plan.itinerary_notes,
        live_data_notice=notice,
        created_at=plan.created_at,
    )


@router.get(
    "/travel/history",
    response_model=List[TravelPlanResponse],
)
def list_travel_plans(
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    rows = (
        db.query(TravelPlan)
        .filter(TravelPlan.user_id == user.id)
        .order_by(TravelPlan.created_at.desc())
        .limit(20)
        .all()
    )

    out: List[TravelPlanResponse] = []

    for rec in rows:
        try:
            loaded = json.loads(
                rec.nearby_places_json or "[]"
            )

            places = (
                [
                    TravelPlaceItem(**place)
                    for place in loaded
                ]
                if isinstance(loaded, list)
                else []
            )

        except (ValueError, TypeError):
            places = []

        out.append(
            TravelPlanResponse(
                id=rec.id,
                origin=rec.origin,
                destination=rec.destination,
                route_summary=rec.route_summary,
                nearby_places=places,
                itinerary_notes=rec.itinerary_notes,
                live_data_notice=(
                    "Saved itinerary. Live traffic/booking "
                    "status requires external live APIs."
                ),
                created_at=rec.created_at,
            )
        )

    return out


# ============================================================
# FEATURE 19: MULTI-DEVICE SYNC
# ============================================================

@router.get(
    "/devices/sync",
    response_model=MultiDeviceOverviewResponse,
)
def get_multi_device_sync_overview(
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    devices = (
        db.query(DeviceRegistration)
        .filter(DeviceRegistration.user_id == user.id)
        .order_by(DeviceRegistration.last_seen_at.desc())
        .all()
    )

    checkpoints = (
        db.query(SyncCheckpoint)
        .filter(SyncCheckpoint.user_id == user.id)
        .order_by(SyncCheckpoint.synced_at.desc())
        .limit(20)
        .all()
    )

    notes_count = (
        db.query(KnowledgeDocument)
        .filter(KnowledgeDocument.user_id == user.id)
        .count()
    )

    memories_count = (
        db.query(MemoryRecord)
        .filter(MemoryRecord.user_id == user.id)
        .count()
    )

    expenses_count = (
        db.query(ExpenseRecord)
        .filter(ExpenseRecord.user_id == user.id)
        .count()
    )

    return MultiDeviceOverviewResponse(
        devices=[
            {
                "id": device.id,
                "device_identifier": device.device_identifier,
                "device_name": device.device_name,
                "platform": device.platform,
                "app_version": device.app_version,
                "is_active": device.is_active,
                "last_seen_at": (
                    device.last_seen_at.isoformat()
                    if device.last_seen_at
                    else None
                ),
            }
            for device in devices
        ],
        checkpoints=[
            SyncCheckpointResponse(
                id=checkpoint.id,
                device_identifier=checkpoint.device_identifier,
                scope=checkpoint.scope,
                conflict_policy=checkpoint.conflict_policy,
                synced_items_count=checkpoint.synced_items_count,
                synced_at=checkpoint.synced_at,
            )
            for checkpoint in checkpoints
        ],
        notes_count=notes_count,
        memories_count=memories_count,
        expenses_count=expenses_count,
    )


@router.post(
    "/devices/sync",
    response_model=SyncCheckpointResponse,
    status_code=status.HTTP_201_CREATED,
)
def sync_device_state(
    payload: SyncPushRequest,
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth

    device_id = sanitize_text(
        payload.device_identifier,
        120,
    )

    if len(device_id) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="device_identifier must be at least 3 characters.",
        )

    device = (
        db.query(DeviceRegistration)
        .filter(
            DeviceRegistration.user_id == user.id,
            DeviceRegistration.device_identifier == device_id,
        )
        .first()
    )

    if not device:
        device = DeviceRegistration(
            user_id=user.id,
            device_identifier=device_id,
            device_name=f"Linked Device ({device_id[:16]})",
            platform="android",
        )
        db.add(device)
    else:
        device.last_seen_at = datetime.now(timezone.utc)

    total_items = (
        db.query(MemoryRecord)
        .filter(MemoryRecord.user_id == user.id)
        .count()
        + db.query(KnowledgeDocument)
        .filter(KnowledgeDocument.user_id == user.id)
        .count()
        + db.query(ExpenseRecord)
        .filter(ExpenseRecord.user_id == user.id)
        .count()
    )

    checkpoint = SyncCheckpoint(
        user_id=user.id,
        device_identifier=device_id,
        scope=sanitize_text(payload.scope, 40) or "ALL",
        conflict_policy=payload.conflict_policy,
        synced_items_count=total_items,
    )

    db.add(checkpoint)
    db.commit()
    db.refresh(checkpoint)

    return SyncCheckpointResponse(
        id=checkpoint.id,
        device_identifier=checkpoint.device_identifier,
        scope=checkpoint.scope,
        conflict_policy=checkpoint.conflict_policy,
        synced_items_count=checkpoint.synced_items_count,
        synced_at=checkpoint.synced_at,
    )


# ============================================================
# FEATURE 20: SELF-DIAGNOSTIC SYSTEM
# ============================================================

@router.post(
    "/diagnostics/run",
    response_model=DiagnosticReportResponse,
)
def run_self_diagnostics(
    payload: DiagnosticCheckInput,
    auth=Depends(get_current_user_and_session),
    db: Session = Depends(get_db),
):
    user, _ = auth
    settings = get_settings()

    db_ok, db_err = check_database_health(db)

    redis_ok = False
    redis_err = None

    if settings.redis_configured:
        redis_ok, redis_err = redis_client.ping()

    suggestions: List[str] = []

    if not db_ok:
        suggestions.append(
            f"PostgreSQL unreachable ({db_err}). "
            "Verify DATABASE_URL and Alembic migrations."
        )

    if settings.redis_configured and not redis_ok:
        suggestions.append(
            f"Redis unreachable ({redis_err}); "
            "rate limiter using local memory fallback."
        )

    if not settings.online_ai_configured:
        required_key = (
            "OPENAI_API_KEY"
            if settings.active_ai_provider == "openai"
            else "GEMINI_API_KEY"
        )

        suggestions.append(
            f"Configure {required_key} on backend "
            "for Cloud AI, Vision & Translator."
        )

    if not settings.search_configured:
        suggestions.append(
            "Configure TAVILY_API_KEY on backend "
            "to enable web search."
        )

    if not payload.mic_permission:
        suggestions.append(
            "Grant RECORD_AUDIO permission for voice commands, "
            "wake-word, and recorder."
        )

    if not payload.camera_permission:
        suggestions.append(
            "Grant CAMERA permission to activate Live Camera AI."
        )

    if not payload.device_online:
        suggestions.append(
            "Device offline: local offline brain commands remain available."
        )

    overall = (
        "HEALTHY"
        if db_ok and settings.online_ai_configured
        else ("DEGRADED" if db_ok else "CRITICAL")
    )

    event = DiagnosticEvent(
        user_id=user.id,
        component="FULL_SYSTEM_CHECK",
        status=overall,
        detail=(
            f"db={db_ok}, redis={redis_ok}, "
            f"ai_provider={settings.active_ai_provider}, "
            f"ai_model={settings.active_ai_model}, "
            f"ai_configured={settings.online_ai_configured}"
        )[:255],
    )

    db.add(event)
    db.commit()

    recent = (
        db.query(DiagnosticEvent)
        .filter(DiagnosticEvent.user_id == user.id)
        .order_by(DiagnosticEvent.created_at.desc())
        .limit(15)
        .all()
    )

    return DiagnosticReportResponse(
        backend_ok=True,
        database_ok=db_ok,
        redis_ok=redis_ok,
        openai_configured=settings.online_ai_configured,
        search_api_configured=settings.search_configured,
        overall_status=overall,
        troubleshooting_suggestions=suggestions,
        recent_events=[
            {
                "id": event.id,
                "component": event.component,
                "status": event.status,
                "detail": event.detail,
                "created_at": event.created_at.isoformat(),
            }
            for event in recent
        ],
    )
    
