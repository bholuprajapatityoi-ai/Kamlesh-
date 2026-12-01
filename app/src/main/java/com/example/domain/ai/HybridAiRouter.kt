package com.example.domain.ai

import com.example.core.ApiErrorMapper
import com.example.core.BackendConfig
import com.example.core.BackendConfigStatus
import com.example.core.BackendEndpointInfo
import com.example.data.remote.GoluApiService
import com.example.data.remote.dto.AiChatRequestDto
import com.example.data.remote.dto.ClearContextRequestDto
import com.example.data.remote.dto.ConversationTurnDto
import com.example.domain.golu2.OfflineBrainV2
import com.example.domain.model.ChatMessage
import com.example.domain.model.GoluLanguage
import com.example.domain.model.GoluSettings
import com.example.domain.model.IntentType
import com.example.domain.model.RoutingTarget
import java.util.UUID

data class HybridAiResult(
    val reply: String,
    val routingTarget: RoutingTarget,
    val intentType: IntentType,
    val isError: Boolean = false,
    val requiresConfirmation: Boolean = false,
    val pendingMemoryContent: String? = null,
    val pendingMemoryCategory: String? = null,
    val pendingCallTarget: String? = null,
    val pendingWhatsAppRecipient: String? = null,
    val pendingWhatsAppDraft: String? = null,
)

/**
 * Hybrid Online + Offline AI Router:
 * 1. Classifies intent locally.
 * 2. Requires confirmation for sensitive actions, cloud memory saving, calls, and WhatsApp drafts.
 * 3. Routes offline commands, local notes, timers, alarms & native Android actions locally.
 * 4. Checks live connectivity before calling Online Gemini Backend; never pretends Gemini works offline.
 * 5. Preserves and forwards recent conversation turns seamlessly across offline <-> online switches.
 */
class HybridAiRouter(
    private val api: GoluApiService,
    private val offlineCommandEngine: OfflineCommandEngine,
    private val endpointProvider: () -> BackendEndpointInfo = { BackendConfig.evaluateConfigured() },
    private val networkOnlineProvider: () -> Boolean = { offlineCommandEngine.isDeviceOnline() },
) {
    private var temporarySessionId: String = UUID.randomUUID().toString()
    private val temporaryTurns = mutableListOf<Pair<String, String>>()

    fun seedHistory(messages: List<ChatMessage>) {
        temporaryTurns.clear()
        var pendingUser: String? = null
        messages.forEach { msg ->
            if (msg.isFromUser) {
                pendingUser = msg.text
            } else if (!msg.isError && pendingUser != null) {
                temporaryTurns.add(pendingUser!! to msg.text)
                pendingUser = null
            }
        }
        while (temporaryTurns.size > 12) {
            temporaryTurns.removeAt(0)
        }
    }

    suspend fun processInput(
        userText: String,
        settings: GoluSettings,
        confirmedSensitive: Boolean = false,
    ): HybridAiResult {
        val intent = IntentClassifier.classify(userText, hasPriorContext = temporaryTurns.isNotEmpty())

        if (intent == IntentType.SENSITIVE_ACTION && !confirmedSensitive) {
            return HybridAiResult(
                reply =
                    "Boss, yeh sensitive action lag raha hai (\"$userText\"). Kya aap confirm karte hain ki main aage badhun?",
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = intent,
                requiresConfirmation = true,
            )
        }

        val deviceOnline = networkOnlineProvider()
        val endpoint = endpointProvider()
        val endpointReady =
            endpoint.status == BackendConfigStatus.READY_HTTPS ||
                endpoint.status == BackendConfigStatus.READY_EMULATOR_DEV

        // If user says "ye yaad rakhna" while offline or backend unconfigured, save locally as a note cleanly
        if (intent == IntentType.MEMORY_SAVE && (!deviceOnline || !endpointReady)) {
            val savedLocally = offlineCommandEngine.saveOfflineNoteFallback(userText, settings)
            recordTemporaryTurn(userText, savedLocally.reply, settings.keepSessionContext)
            return HybridAiResult(
                reply = savedLocally.reply,
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = IntentType.LOCAL_NOTE_SAVE,
            )
        }

        // Try local offline command / Android native action first
        val offlineRes = offlineCommandEngine.tryExecute(userText, intent, settings, confirmedSensitive)
        if (offlineRes.handled) {
            recordTemporaryTurn(userText, offlineRes.reply, settings.keepSessionContext)
            return HybridAiResult(
                reply = offlineRes.reply,
                routingTarget = offlineRes.target,
                intentType = intent,
                requiresConfirmation = offlineRes.requiresConfirmation,
                pendingMemoryContent = offlineRes.pendingMemoryContent,
                pendingMemoryCategory = offlineRes.pendingMemoryCategory,
                pendingCallTarget = offlineRes.pendingCallTarget,
                pendingWhatsAppRecipient = offlineRes.pendingWhatsAppRecipient,
                pendingWhatsAppDraft = offlineRes.pendingWhatsAppDraft,
            )
        }

        val offlineV2 = OfflineBrainV2.evaluateLocalQuery(userText)
        if (offlineV2.handled) {
            recordTemporaryTurn(userText, offlineV2.reply, settings.keepSessionContext)
            return HybridAiResult(
                reply = offlineV2.reply,
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = intent,
            )
        }

        val predefinedOffline = offlineCommandEngine.tryPredefinedOfflineReply(userText, settings)
        if (predefinedOffline != null && predefinedOffline.handled) {
            recordTemporaryTurn(userText, predefinedOffline.reply, settings.keepSessionContext)
            return HybridAiResult(
                reply = predefinedOffline.reply,
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = intent,
            )
        }

        // Automatic Offline Switch: never attempt doomed network calls or pretend Gemini works offline
        if (!deviceOnline) {
            val honestOfflineReply = buildHonestOfflineBoundaryReply(settings.language)
            recordTemporaryTurn(userText, honestOfflineReply, settings.keepSessionContext)
            return HybridAiResult(
                reply = honestOfflineReply,
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = intent,
                isError = false,
            )
        }

        // Route to Online Gemini AI Backend (FastAPI -> Gemini / Online Search / Daily Life DB)
        if (!endpointReady) {
            return HybridAiResult(
                reply =
                    "Boss, Gemini Online AI abhi backend configuration na hone ke kaaran unavailable hai (never faked offline). Offline mein main apps, WhatsApp, calls (confirm ke saath), alarm, timer, local notes, time/date, battery aur math chala sakta hoon.",
                routingTarget = RoutingTarget.OFFLINE_ENGINE,
                intentType = intent,
                isError = true,
            )
        }

        return runCatching {
            val sessionForCall = if (settings.keepSessionContext) temporarySessionId else null
            val recentHistory =
                if (settings.keepSessionContext) {
                    temporaryTurns.takeLast(6).flatMap { (userMsg, assistantMsg) ->
                        listOf(
                            ConversationTurnDto(role = "user", content = userMsg),
                            ConversationTurnDto(role = "assistant", content = assistantMsg),
                        )
                    }
                } else {
                    emptyList()
                }
            val res =
                api.chat(
                    AiChatRequestDto(
                        message = userText,
                        language = settings.language.label,
                        responseStyle = settings.responseStyle.label,
                        sessionId = sessionForCall,
                        history = recentHistory,
                    )
                )
            if (res.sessionId.isNotBlank()) {
                temporarySessionId = res.sessionId
            }
            recordTemporaryTurn(userText, res.reply, settings.keepSessionContext)
            HybridAiResult(
                reply = res.reply,
                routingTarget =
                    if (res.route == "OFFLINE_ENGINE") RoutingTarget.OFFLINE_ENGINE
                    else RoutingTarget.ONLINE_AI_BACKEND,
                intentType = intent,
                requiresConfirmation = res.requiresConfirmation,
            )
        }.getOrElse { throwable ->
            if (throwable is kotlinx.coroutines.CancellationException) throw throwable
            val mapped = ApiErrorMapper.map(throwable)
            val friendlyMsg =
                when (mapped.httpCode) {
                    401 ->
                        "Boss, Online Gemini AI use karne ke liye Profile tab mein sign in karna zaroori hai (401 Unauthorized). Offline commands abhi bhi chalenge."
                    429 ->
                        "Boss, abhi AI requests limit reach ho gayi hai (429). Thodi der baad dubara try kijiye; offline commands ready hain."
                    503 ->
                        "Boss, backend par Gemini AI key abhi configure nahi hai (503). Offline commands (apps, alarm, timer, local notes, time/battery) active hain!"
                    502, 504 ->
                        "Boss, Gemini backend abhi respond nahi kar paya (HTTP ${mapped.httpCode}). Dubara try karein ya offline commands use karein."
                    else ->
                        "Online AI unreachable (${mapped.message}). Offline Mode fallback active hai — apps, alarms, timers aur local notes bina internet chalenge, Boss!"
                }
            HybridAiResult(
                reply = friendlyMsg,
                routingTarget = RoutingTarget.ONLINE_AI_BACKEND,
                intentType = intent,
                isError = true,
            )
        }
    }

    private fun buildHonestOfflineBoundaryReply(language: GoluLanguage): String =
        when (language) {
            GoluLanguage.HINDI ->
                "बॉस, अभी इंटरनेट नहीं है (Offline Mode)। Gemini AI ऑफ़लाइन काम नहीं करता। ऑफ़लाइन मोड में मैं ऐप्स खोल सकता हूँ, WhatsApp/कॉल (कन्फर्मेशन के साथ), अलार्म/टाइमर सेट कर सकता हूँ, लोकल नोट्स सेव/पढ़ सकता हूँ और समय/बैटरी/गणित बता सकता हूँ।"
            GoluLanguage.ENGLISH ->
                "Boss, you are in Offline Mode right now. Gemini AI requires an internet connection and does not run offline. Offline, I can open apps, open WhatsApp or the phone dialer (with confirmation), set alarms and timers, save/read local notes, and check time, date, battery, or math."
            GoluLanguage.HINGLISH ->
                "Boss, abhi aap Offline Mode mein hain (internet unavailable). Gemini AI sirf Online Mode mein chalta hai. Offline mein main apps open kar sakta hoon, WhatsApp/call (confirmation ke saath), alarm & timer laga sakta hoon, local notes save/read kar sakta hoon, aur time/date/battery/math bata sakta hoon."
        }

    private fun recordTemporaryTurn(user: String, assistant: String, keepContext: Boolean) {
        if (!keepContext) return
        temporaryTurns.add(user to assistant)
        if (temporaryTurns.size > 12) {
            temporaryTurns.removeAt(0)
        }
    }

    suspend fun clearTemporaryContext() {
        temporaryTurns.clear()
        val oldSession = temporarySessionId
        temporarySessionId = UUID.randomUUID().toString()
        if (!networkOnlineProvider()) return
        val endpoint = endpointProvider()
        if (endpoint.status == BackendConfigStatus.READY_HTTPS ||
            endpoint.status == BackendConfigStatus.READY_EMULATOR_DEV
        ) {
            runCatching { api.clearAiContext(ClearContextRequestDto(sessionId = oldSession)) }
        }
    }
}
