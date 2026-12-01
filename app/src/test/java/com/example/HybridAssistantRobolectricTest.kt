package com.example

import android.app.Application
import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import com.example.core.BackendConfig
import com.example.core.BackendConfigStatus
import com.example.core.BackendEndpointInfo
import com.example.core.BatteryTelemetry
import com.example.data.local.LocalAssistantStore
import com.example.data.remote.GoluApiService
import com.example.data.remote.dto.AiChatRequestDto
import com.example.data.remote.dto.AiChatResponseDto
import com.example.domain.ai.AndroidActionExecutor
import com.example.domain.ai.HybridAiRouter
import com.example.domain.ai.IntentClassifier
import com.example.domain.ai.OfflineCommandEngine
import com.example.domain.model.ActivityLogItem
import com.example.domain.model.AuthState
import com.example.domain.model.BackendDiagnostics
import com.example.domain.model.ChatMessage
import com.example.domain.model.ConnectionPhase
import com.example.domain.model.GoluLanguage
import com.example.domain.model.GoluSettings
import com.example.domain.model.IntentType
import com.example.domain.model.RoutingTarget
import com.example.domain.model.VoiceState
import com.example.domain.model.WakeWordState
import com.example.presentation.screens.HomeScreen
import com.example.ui.theme.GoluTheme
import java.lang.reflect.Proxy
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class HybridAssistantRobolectricTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun `offline commands handle timers, alarms, confirmed calls, local notes, and predefined responses`() =
        runBlocking {
            val context = ApplicationProvider.getApplicationContext<Application>()
            val store = LocalAssistantStore(context)
            store.clearNotes()
            val executor = AndroidActionExecutor(context)
            val engine = OfflineCommandEngine(context, executor, store)
            val settings = GoluSettings(language = GoluLanguage.HINGLISH)

            // 1. Timer classification and Android AlarmClock.ACTION_SET_TIMER dispatch
            assertEquals(IntentType.SET_TIMER, IntentClassifier.classify("5 minute ka timer lagao"))
            val timerRes = engine.tryExecute("5 minute ka timer lagao", IntentType.SET_TIMER, settings)
            assertTrue(timerRes.handled)
            assertEquals(RoutingTarget.ANDROID_ACTION, timerRes.target)
            val startedTimerIntent = shadowOf(context).nextStartedActivity
            assertNotNull(startedTimerIntent)
            assertEquals(AlarmClock.ACTION_SET_TIMER, startedTimerIntent.action)
            assertEquals(300, startedTimerIntent.getIntExtra(AlarmClock.EXTRA_LENGTH, -1))

            // 2. Alarm classification and dispatch
            assertEquals(IntentType.SET_ALARM, IntentClassifier.classify("Subah 6 baje alarm lagao"))
            val alarmRes = engine.tryExecute("Subah 6 baje alarm lagao", IntentType.SET_ALARM, settings)
            assertTrue(alarmRes.handled)
            val startedAlarmIntent = shadowOf(context).nextStartedActivity
            assertNotNull(startedAlarmIntent)
            assertEquals(AlarmClock.ACTION_SET_ALARM, startedAlarmIntent.action)
            assertEquals(6, startedAlarmIntent.getIntExtra(AlarmClock.EXTRA_HOUR, -1))

            // 3. Call requires confirmation first, then opens dialer on confirm
            val callUnconfirmed =
                engine.tryExecute("Call 9876543210", IntentType.CALL_CONTACT, settings, confirmedSensitive = false)
            assertTrue(callUnconfirmed.handled)
            assertTrue(callUnconfirmed.requiresConfirmation)
            assertEquals("Call 9876543210", callUnconfirmed.pendingCallTarget)

            val callConfirmed =
                engine.tryExecute("Call 9876543210", IntentType.CALL_CONTACT, settings, confirmedSensitive = true)
            assertTrue(callConfirmed.handled)
            assertFalse(callConfirmed.requiresConfirmation)
            val dialIntent = shadowOf(context).nextStartedActivity
            assertNotNull(dialIntent)
            assertEquals(Intent.ACTION_DIAL, dialIntent.action)
            assertEquals("tel:9876543210", dialIntent.dataString)

            // 4. Local Notes save & read offline
            assertEquals(IntentType.LOCAL_NOTE_SAVE, IntentClassifier.classify("save note buy milk at 6pm"))
            val saveNoteRes = engine.tryExecute("save note buy milk at 6pm", IntentType.LOCAL_NOTE_SAVE, settings)
            assertTrue(saveNoteRes.handled)
            assertTrue(saveNoteRes.reply.contains("buy milk at 6pm"))

            assertEquals(IntentType.LOCAL_NOTE_READ, IntentClassifier.classify("show my notes"))
            val readNotesRes = engine.tryExecute("show my notes", IntentType.LOCAL_NOTE_READ, settings)
            assertTrue(readNotesRes.handled)
            assertTrue(readNotesRes.reply.contains("buy milk at 6pm"))

            // 5. Predefined offline assistant replies in Hindi/Hinglish/English
            val helpRes = engine.tryPredefinedOfflineReply("what can you do offline", settings)
            assertNotNull(helpRes)
            assertTrue(helpRes!!.reply.contains("Offline Mode"))
        }

    @Test
    fun `automatic mode switching preserves conversation history and never fakes gemini offline`() =
        runBlocking {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val store = LocalAssistantStore(context)
            store.clearNotes()

            val onlineFlag = AtomicBoolean(false)
            val apiCallCount = AtomicInteger(0)
            var lastCapturedRequest: AiChatRequestDto? = null

            val fakeApi =
                Proxy.newProxyInstance(
                    GoluApiService::class.java.classLoader,
                    arrayOf(GoluApiService::class.java),
                ) { _, method, args ->
                    if (method.name == "chat") {
                        apiCallCount.incrementAndGet()
                        val req = args[0] as AiChatRequestDto
                        lastCapturedRequest = req
                        AiChatResponseDto(
                            reply = "Namaste Boss! Gemini Online response for: ${req.message}",
                            route = "ONLINE_AI_BACKEND",
                            intent = "EXPLANATION",
                            sessionId = req.sessionId ?: "s-1",
                            provider = "gemini",
                            model = "gemini-2.5-flash",
                        )
                    } else {
                        throw UnsupportedOperationException("Unstubbed ${method.name}")
                    }
                } as GoluApiService

            val engine = OfflineCommandEngine(context, AndroidActionExecutor(context), store)
            val router =
                HybridAiRouter(
                    api = fakeApi,
                    offlineCommandEngine = engine,
                    endpointProvider = {
                        BackendEndpointInfo(
                            baseUrl = "https://golu.example.com/",
                            status = BackendConfigStatus.READY_HTTPS,
                            diagnosticMessage = "HTTPS configured",
                        )
                    },
                    networkOnlineProvider = { onlineFlag.get() },
                )

            val settings = GoluSettings(language = GoluLanguage.HINGLISH, keepSessionContext = true)

            // 1. Offline: knowledge query MUST stay local and NEVER pretend Gemini is working
            val offlineChat = router.processInput("Photosynthesis samjhao", settings)
            assertEquals(RoutingTarget.OFFLINE_ENGINE, offlineChat.routingTarget)
            assertEquals(0, apiCallCount.get())
            assertTrue(offlineChat.reply.contains("Offline Mode"))
            assertTrue(offlineChat.reply.contains("Gemini AI"))

            // 2. Offline: memory request saves locally instead of failing
            val offlineMem = router.processInput("GOLU ye yaad rakhna meri fav tea masala chai hai", settings)
            assertEquals(RoutingTarget.OFFLINE_ENGINE, offlineMem.routingTarget)
            assertTrue(store.getNotesSnapshot().any { it.content.contains("masala chai") })

            // 3. Internet returns -> automatic switch to Online Gemini Backend + history preserved!
            onlineFlag.set(true)
            val onlineChat = router.processInput("Quantum computing explain karo", settings)
            assertEquals(RoutingTarget.ONLINE_AI_BACKEND, onlineChat.routingTarget)
            assertEquals(1, apiCallCount.get())
            assertTrue(onlineChat.reply.contains("Gemini Online response"))
            val capturedRequest = requireNotNull(lastCapturedRequest)
            assertTrue(capturedRequest.history.isNotEmpty())
            assertTrue(
                capturedRequest.history.any { it.content.contains("Photosynthesis samjhao") }
            )
        }

    @Test
    fun `local assistant store persists chat history, offline command history, and local notes across reloads`() =
        runBlocking {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val store1 = LocalAssistantStore(context)
            store1.clearNotes()
            store1.clearChatHistory()
            store1.clearActivityHistory()

            store1.saveNote("Call electrician tomorrow")
            val messages =
                listOf(
                    ChatMessage(id = "u1", isFromUser = true, text = "Time kya hua?"),
                    ChatMessage(
                        id = "a1",
                        isFromUser = false,
                        text = "Boss, abhi time 10:00 AM hua hai.",
                        routingTarget = RoutingTarget.OFFLINE_ENGINE,
                        intentType = IntentType.TIME_QUERY,
                    ),
                )
            val activities =
                listOf(
                    ActivityLogItem(
                        id = "act1",
                        title = "GOLU (OFFLINE ENGINE)",
                        subtitle = "Intent: TIME_QUERY",
                        source = RoutingTarget.OFFLINE_ENGINE,
                    )
                )
            store1.saveChatHistory(messages)
            store1.saveActivityHistory(activities)

            // Simulate app restart with a fresh store instance reading DataStore
            val store2 = LocalAssistantStore(context)
            val restoredNotes = store2.loadNotes()
            val restoredChat = store2.loadChatHistory()
            val restoredActivities = store2.loadActivityHistory()

            assertTrue(restoredNotes.any { it.content == "Call electrician tomorrow" })
            assertEquals(2, restoredChat.size)
            assertEquals("Time kya hua?", restoredChat[0].text)
            assertEquals(RoutingTarget.OFFLINE_ENGINE, restoredChat[1].routingTarget)
            assertEquals(1, restoredActivities.size)
            assertEquals("GOLU (OFFLINE ENGINE)", restoredActivities[0].title)
        }

    @Test
    fun `home screen shows accurate online offline status, keeps retry working, and never exposes gemini api keys`() {
        // Security assertion: BuildConfig must never contain any Gemini API key field
        val buildConfigFields = BuildConfig::class.java.declaredFields.map { it.name }
        assertFalse(buildConfigFields.any { it.contains("GEMINI", ignoreCase = true) })

        var retryClicks = 0
        composeRule.setContent {
            GoluTheme(darkTheme = true) {
                HomeScreen(
                    settings = GoluSettings(),
                    authState = AuthState.Unauthenticated,
                    diagnostics =
                        BackendDiagnostics(
                            connectionPhase = ConnectionPhase.OFFLINE,
                            configStatus = BackendConfigStatus.READY_HTTPS,
                            isDeviceOnline = false,
                            isBackendReachable = false,
                            statusSummary = "Offline",
                        ),
                    voiceState = VoiceState.IDLE,
                    wakeWordState = WakeWordState.DISABLED,
                    audioLevel = 0f,
                    partialTranscript = "",
                    voiceError = null,
                    battery = BatteryTelemetry(85, false),
                    currentTime = "10:15 AM",
                    currentDate = "Wed, 25 Nov 2026",
                    onMicClick = {},
                    onStopVoice = {},
                    onPauseVoice = {},
                    onResumeVoice = {},
                    onQuickAction = {},
                    onOpenApps = {},
                    onNavigateToSettings = {},
                    onNavigateToConversation = {},
                    onNavigateToProfile = {},
                    onRetryConnection = { retryClicks += 1 },
                )
            }
        }
        composeRule.waitForIdle()
        composeRule.onNodeWithText("OFFLINE").assertIsDisplayed()
        composeRule
            .onNodeWithTag("home_connection_banner")
            .performScrollTo()
            .assertIsDisplayed()
            .performClick()
        assertEquals(1, retryClicks)
    }

    @Test
    fun `hybrid router preserves backend session id and handles api or network failures gracefully`() =
        runBlocking {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val store = LocalAssistantStore(context)
            var nextError: Throwable? = null
            val seenSessionIds = mutableListOf<String?>()

            val fakeApi =
                Proxy.newProxyInstance(
                    GoluApiService::class.java.classLoader,
                    arrayOf(GoluApiService::class.java),
                ) { _, method, args ->
                    if (method.name == "chat") {
                        val req = args[0] as AiChatRequestDto
                        seenSessionIds.add(req.sessionId)
                        nextError?.let { throw it }
                        AiChatResponseDto(
                            reply = "Gemini reply",
                            route = "ONLINE_AI_BACKEND",
                            intent = "GENERAL_KNOWLEDGE",
                            sessionId = "server-session-99",
                            provider = "gemini",
                            model = "gemini-2.5-flash",
                        )
                    } else {
                        throw UnsupportedOperationException("Unstubbed ${method.name}")
                    }
                } as GoluApiService

            val router =
                HybridAiRouter(
                    api = fakeApi,
                    offlineCommandEngine = OfflineCommandEngine(context, AndroidActionExecutor(context), store),
                    endpointProvider = {
                        BackendEndpointInfo(
                            baseUrl = "https://kamlesh-golu-api.onrender.com/",
                            status = BackendConfigStatus.READY_HTTPS,
                            diagnosticMessage = "Ready",
                        )
                    },
                    networkOnlineProvider = { true },
                )

            val settings = GoluSettings(language = GoluLanguage.HINGLISH, keepSessionContext = true)
            val ok = router.processInput("Tell me about Mars", settings)
            assertFalse(ok.isError)
            assertEquals("Gemini reply", ok.reply)

            // Next turn sends server-assigned session id
            val ok2 = router.processInput("What about Jupiter", settings)
            assertFalse(ok2.isError)
            assertEquals("server-session-99", seenSessionIds.last())

            // Network IOException returns clean error + offline fallback notice
            nextError = java.io.IOException("timeout")
            val netFail = router.processInput("Explain black holes", settings)
            assertTrue(netFail.isError)
            assertTrue(netFail.reply.contains("Offline Mode fallback"))
        }
}
