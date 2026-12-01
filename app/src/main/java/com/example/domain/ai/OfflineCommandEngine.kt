package com.example.domain.ai

import android.content.Context
import com.example.core.DeviceTelemetry
import com.example.data.local.LocalAssistantStore
import com.example.domain.model.GoluLanguage
import com.example.domain.model.GoluSettings
import com.example.domain.model.IntentType
import com.example.domain.model.ResponseStyle
import com.example.domain.model.RoutingTarget

data class OfflineCommandResponse(
    val reply: String,
    val target: RoutingTarget,
    val handled: Boolean,
    val requiresConfirmation: Boolean = false,
    val pendingMemoryContent: String? = null,
    val pendingMemoryCategory: String? = null,
    val pendingCallTarget: String? = null,
    val pendingWhatsAppRecipient: String? = null,
    val pendingWhatsAppDraft: String? = null,
)

/**
 * On-Device Offline Command Engine.
 * Handles time, date, battery, greetings, app launching, settings, volume/media,
 * alarms, countdown timers, local notes, offline command history, predefined responses,
 * memory save proposals, confirmed calls, and WhatsApp compose drafts locally.
 */
class OfflineCommandEngine(
    private val context: Context,
    private val actionExecutor: AndroidActionExecutor,
    private val localAssistantStore: LocalAssistantStore? = null,
) {
    fun isDeviceOnline(): Boolean = DeviceTelemetry.isNetworkAvailable(context)

    fun tryExecute(
        text: String,
        intentType: IntentType,
        settings: GoluSettings,
        confirmedSensitive: Boolean = false,
    ): OfflineCommandResponse {
        val playful = settings.responseStyle == ResponseStyle.PLAYFUL_BOSS
        val hindi = settings.language == GoluLanguage.HINDI
        val english = settings.language == GoluLanguage.ENGLISH
        val t = text.lowercase().trim()

        return when (intentType) {
            IntentType.LOCAL_NOTE_SAVE -> {
                val extracted = extractNoteText(text)
                if (extracted.length < 2) {
                    val promptReply =
                        when {
                            hindi -> "बॉस, नोट में क्या लिखना है? कृपया पूरा संदेश बताएं (जैसे 'save note दूध लाना है')।"
                            english -> "Boss, what should I write in the local note? Say e.g. 'save note buy milk at 6pm'."
                            else -> "Boss, note mein kya save karoon? Jaise 'save note shaam ko call karna hai'."
                        }
                    OfflineCommandResponse(promptReply, RoutingTarget.OFFLINE_ENGINE, true)
                } else {
                    localAssistantStore?.saveNote(extracted)
                    val savedReply =
                        when {
                            hindi -> "बॉस, लोकल नोट सेव हो गया: \"$extracted\" (इंटरनेट के बिना भी उपलब्ध)।"
                            english -> "Boss, saved note locally on your device: \"$extracted\"."
                            else -> "Boss, local note device par save kar diya: \"$extracted\" (offline bhi access hoga)."
                        }
                    OfflineCommandResponse(savedReply, RoutingTarget.OFFLINE_ENGINE, true)
                }
            }

            IntentType.LOCAL_NOTE_READ -> {
                val notes = localAssistantStore?.getNotesSnapshot().orEmpty()
                val reply =
                    if (notes.isEmpty()) {
                        when {
                            hindi -> "बॉस, अभी कोई लोकल नोट सेव नहीं है। 'save note ...' बोलकर नया नोट जोड़ें।"
                            english -> "Boss, you have no local notes saved yet. Say 'save note ...' to add one."
                            else -> "Boss, abhi koi local note save nahi hai. 'save note ...' bolkar save kar sakte hain."
                        }
                    } else {
                        val preview =
                            notes.take(5).mapIndexed { index, note ->
                                "${index + 1}. ${note.content} (${DeviceTelemetry.formattedTime(note.createdAt)})"
                            }.joinToString("\n")
                        when {
                            hindi -> "बॉस, आपके ${notes.size} लोकल नोट्स:\n$preview"
                            english -> "Boss, your saved local notes (${notes.size}):\n$preview"
                            else -> "Boss, aapke ${notes.size} local notes:\n$preview"
                        }
                    }
                OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, true)
            }

            IntentType.OFFLINE_HISTORY_QUERY -> {
                val notesCount = localAssistantStore?.getNotesSnapshot()?.size ?: 0
                val reply =
                    when {
                        hindi -> "बॉस, आपकी ऑफ़लाइन कमांड हिस्ट्री 'Activity' टैब में सेव रहती है। अभी $notesCount लोकल नोट्स भी सेव हैं।"
                        english -> "Boss, your command and chat history are saved locally on this device and viewable in the Activity and Chat tabs ($notesCount local notes stored)."
                        else -> "Boss, aapki offline command aur chat history device par locally save hoti hai (Activity aur Chat tab mein dekh sakte hain; $notesCount local notes saved hain)."
                    }
                OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, true)
            }

            IntentType.MEMORY_SAVE -> {
                val extracted =
                    text.replace(Regex("(?i)(golu[, ]*|ye yaad rakhna|yaad rakhna|remember this|remember that)"), "")
                        .trim(' ', ':', ',', '-', '.')
                if (extracted.length < 4) {
                    OfflineCommandResponse(
                        reply = "Boss, kya yaad rakhna hai? Kripya saaf-saaf batayein (jaise 'GOLU, ye yaad rakhna meri fav app Spotify hai').",
                        target = RoutingTarget.OFFLINE_ENGINE,
                        handled = true,
                    )
                } else {
                    val category =
                        when {
                            extracted.contains("app", ignoreCase = true) -> "Favourite Apps"
                            extracted.contains("papa", ignoreCase = true) ||
                                extracted.contains("mummy", ignoreCase = true) ||
                                extracted.contains("number", ignoreCase = true) -> "Contact Nicknames"
                            extracted.contains("timetable", ignoreCase = true) ||
                                extracted.contains("class", ignoreCase = true) -> "Timetable"
                            extracted.contains("routine", ignoreCase = true) -> "Daily Routines"
                            extracted.contains("language", ignoreCase = true) -> "Preferences"
                            else -> "Custom Notes"
                        }
                    OfflineCommandResponse(
                        reply = "Boss, kya aap confirm karte hain ki main yeh Personal Memory ($category) mein save karoon: \"$extracted\"?",
                        target = RoutingTarget.OFFLINE_ENGINE,
                        handled = true,
                        requiresConfirmation = true,
                        pendingMemoryContent = extracted,
                        pendingMemoryCategory = category,
                    )
                }
            }

            IntentType.GREETING -> {
                val reply =
                    when {
                        hindi -> "नमस्ते बॉस! गोलू बिल्कुल तैयार है, बताइए आज क्या धमाल करना है?"
                        english -> "Hello Boss! GOLU is powered up and ready. What's our mission?"
                        playful -> "Hello! Boss, GOLU ready hai! Boliye kya hukum hai mere aaka?"
                        else -> "Hello Boss, GOLU ready hai. Bataiye kya madad karoon?"
                    }
                OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, true)
            }

            IntentType.TIME_QUERY -> {
                val time = DeviceTelemetry.formattedTime()
                val reply =
                    when {
                        hindi -> "बॉस, अभी समय $time हुआ है।"
                        english -> "Boss, the current time is $time."
                        else -> "Boss, abhi time $time hua hai. Ekdum sahi waqt hai kaam shuru karne ka!"
                    }
                OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, true)
            }

            IntentType.DATE_QUERY -> {
                val date = DeviceTelemetry.formattedDate()
                val reply =
                    when {
                        hindi -> "बॉस, आज की तारीख $date है।"
                        english -> "Boss, today's date is $date."
                        else -> "Boss, aaj ki date $date hai!"
                    }
                OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, true)
            }

            IntentType.BATTERY_QUERY -> {
                val battery = DeviceTelemetry.getBatteryTelemetry(context)
                val chargeNote = if (battery.isCharging) "aur phone charge ho raha hai ⚡" else "aur charger disconnected hai"
                val reply =
                    when {
                        hindi -> "बॉस, बैटरी ${battery.levelPercent}% है।"
                        english ->
                            "Boss, battery is at ${battery.levelPercent}%${if (battery.isCharging) " and charging." else "."}"
                        else ->
                            "Boss, battery ${battery.levelPercent}% hai $chargeNote. ${
                                if (battery.levelPercent < 20) "Thoda juice pilaiye phone ko!" else "Aaram se chalega!"
                            }"
                    }
                OfflineCommandResponse(reply, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.PHONE_CONTROL -> {
                val res =
                    when {
                        t.contains("wifi") || t.contains("wi-fi") -> actionExecutor.openSettingsCategory("wifi")
                        t.contains("bluetooth") -> actionExecutor.openSettingsCategory("bluetooth")
                        t.contains("display") -> actionExecutor.openSettingsCategory("display")
                        t.contains("sound setting") -> actionExecutor.openSettingsCategory("sound")
                        t.contains("volume") && (t.contains("up") || t.contains("badhao") || t.contains("increase")) ->
                            actionExecutor.adjustVolume("up")
                        t.contains("volume") && (t.contains("down") || t.contains("kam") || t.contains("decrease")) ->
                            actionExecutor.adjustVolume("down")
                        t.contains("unmute") -> actionExecutor.adjustVolume("unmute")
                        t.contains("mute") -> actionExecutor.adjustVolume("mute")
                        t.contains("next song") -> actionExecutor.dispatchMediaPlayback("next")
                        t.contains("previous song") -> actionExecutor.dispatchMediaPlayback("previous")
                        t.contains("pause music") || t.contains("play music") ->
                            actionExecutor.dispatchMediaPlayback("play_pause")
                        t.contains("phone info") -> {
                            val info = actionExecutor.getDeviceInfoSnapshot()
                            AndroidActionResult(
                                true,
                                "Boss, device ${info.manufacturer} ${info.model}, Android ${info.androidVersion} (SDK ${info.sdkInt}), Timezone ${info.timezoneId}.",
                            )
                        }
                        else -> actionExecutor.openSettings()
                    }
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.WHATSAPP_ACTION -> {
                if (t == "open whatsapp" || t == "whatsapp kholo" || t == "whatsapp khol do" || t == "whatsapp") {
                    val res = actionExecutor.openWhatsApp()
                    return OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
                }
                val recipient =
                    when {
                        t.contains("papa") -> "Papa"
                        t.contains("mummy") -> "Mummy"
                        t.contains("brother") || t.contains("bhai") -> "Brother"
                        t.contains("sister") || t.contains("didi") -> "Sister"
                        else -> "Contact"
                    }
                val draft =
                    when (settings.language) {
                        GoluLanguage.HINDI -> "नमस्ते $recipient, मैं ठीक हूँ। कृपया बताएं।"
                        GoluLanguage.ENGLISH -> "Hello $recipient, hope you are doing well!"
                        GoluLanguage.HINGLISH -> "Namaste $recipient, main pahunch gaya hoon / sab theek hai."
                    }
                OfflineCommandResponse(
                    reply = "Boss, maine $recipient ke liye WhatsApp draft tayyar kiya hai: \"$draft\". Confirm karein ya Phone & WhatsApp tab mein edit karke open karein.",
                    target = RoutingTarget.ANDROID_ACTION,
                    handled = true,
                    requiresConfirmation = true,
                    pendingWhatsAppRecipient = recipient,
                    pendingWhatsAppDraft = draft,
                )
            }

            IntentType.CALL_CONTACT -> {
                if (!confirmedSensitive) {
                    OfflineCommandResponse(
                        reply = "Boss, call lagane se pehle confirm kijiye: \"$text\"?",
                        target = RoutingTarget.ANDROID_ACTION,
                        handled = true,
                        requiresConfirmation = true,
                        pendingCallTarget = text,
                    )
                } else {
                    val res = actionExecutor.openDialer(text)
                    OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
                }
            }

            IntentType.OPEN_APP -> {
                val res = actionExecutor.openAppByQuery(text)
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.SET_TIMER -> {
                val seconds = parseTimerSeconds(text)
                val res = actionExecutor.openTimer(seconds = seconds, message = "GOLU Timer")
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.SET_ALARM -> {
                val (hour, min) = parseAlarmHourMinute(text)
                val res = actionExecutor.openAlarm(hour, min)
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.SET_REMINDER -> {
                val cleaned =
                    text.replace(Regex("(?i)(set reminder|remind me|yaad dilana|calendar)"), "")
                        .trim()
                        .ifBlank { "GOLU Boss Reminder" }
                val res = actionExecutor.openCalendarReminder(cleaned)
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            IntentType.OPEN_SETTINGS -> {
                val res = actionExecutor.openSettings()
                OfflineCommandResponse(res.message, RoutingTarget.ANDROID_ACTION, true)
            }

            else -> OfflineCommandResponse("", RoutingTarget.ONLINE_AI_BACKEND, false)
        }
    }

    fun saveOfflineNoteFallback(rawMemoryText: String, settings: GoluSettings): OfflineCommandResponse {
        val extracted =
            rawMemoryText
                .replace(Regex("(?i)(golu[, ]*|ye yaad rakhna|yaad rakhna|remember this|remember that)"), "")
                .trim(' ', ':', ',', '-', '.')
        localAssistantStore?.saveNote(extracted)
        val reply =
            when (settings.language) {
                GoluLanguage.HINDI ->
                    "बॉस, अभी ऑफ़लाइन मोड है इसलिए क्लाउड मेमोरी उपलब्ध नहीं है, लेकिन मैंने यह नोट लोकल डिवाइस पर सेव कर लिया है: \"$extracted\"।"
                GoluLanguage.ENGLISH ->
                    "Boss, you are offline so cloud memory is unavailable, but I saved this note locally on your device: \"$extracted\"."
                GoluLanguage.HINGLISH ->
                    "Boss, abhi Offline Mode hai isliye cloud memory unreachable hai, par maine yeh note device par locally save kar diya hai: \"$extracted\"."
            }
        return OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, handled = true)
    }

    fun tryPredefinedOfflineReply(text: String, settings: GoluSettings): OfflineCommandResponse? {
        val t = text.lowercase().trim()
        val hindi = settings.language == GoluLanguage.HINDI
        val english = settings.language == GoluLanguage.ENGLISH

        val reply =
            when {
                containsAny(t, "who are you", "tum kaun ho", "aap kaun", "what is your name", "tumhara naam") ->
                    when {
                        hindi -> "बॉस, मैं GOLU हूँ — आपका हाइब्रिड ऑनलाइन + ऑफ़लाइन पर्सनल एआई असिस्टेंट।"
                        english -> "I'm GOLU, your hybrid online and offline personal AI assistant, Boss."
                        else -> "Main GOLU hoon Boss — aapka smart hybrid online + offline AI assistant!"
                    }
                containsAny(t, "what can you do", "kya kar sakte ho", "offline features", "help me", "madad") ->
                    when {
                        hindi -> "बॉस, ऑफ़लाइन मोड में मैं ऐप्स खोल सकता हूँ, WhatsApp/कॉल डायलर (कन्फर्मेशन के साथ), अलार्म और टाइमर लगा सकता हूँ, लोकल नोट्स सेव/पढ़ सकता हूँ, और समय/तारीख/बैटरी/गणित बता सकता हूँ। जेमिनी एआई ऑनलाइन मोड में काम करता है।"
                        english -> "Boss, offline I can open apps, open WhatsApp or the phone dialer (with confirmation), set alarms and timers, save and read local notes, and check time, date, battery, math, and conversions. Gemini AI conversations require internet."
                        else -> "Boss, Offline Mode mein main installed apps khol sakta hoon, WhatsApp/call (confirmation ke saath), alarm aur timer laga sakta hoon, local notes save/read kar sakta hoon, aur time/date/battery/math bata sakta hoon. Gemini AI ke liye internet zaroori hai."
                    }
                containsAny(t, "thank you", "thanks", "shukriya", "dhanyavad", "thnx") ->
                    when {
                        hindi -> "आपका स्वागत है बॉस! हमेशा तैयार।"
                        english -> "Anytime, Boss! Ready whenever you need me."
                        else -> "Anytime Boss! GOLU hamesha aapki seva mein haazir hai."
                    }
                containsAny(t, "good night", "shubh ratri", "bye", "alvida", "see you") ->
                    when {
                        hindi -> "शुभ रात्रि बॉस! आराम कीजिए, कोई ज़रूरत हो तो बस आवाज़ दीजिए।"
                        english -> "See you soon, Boss! Call me anytime you need help."
                        else -> "Good night / Bye Boss! Jab chahein bas 'Hey Golu' boliye."
                    }
                else -> null
            } ?: return null

        return OfflineCommandResponse(reply, RoutingTarget.OFFLINE_ENGINE, handled = true)
    }

    private fun extractNoteText(rawText: String): String =
        rawText
            .replace(
                Regex("(?i)(golu[, ]*|please|save note|add note|create note|make a note|take a note|note save karo|note save|note likho|note banao|note karo|local note)"),
                "",
            )
            .trim(' ', ':', ',', '-', '.')

    private fun parseAlarmHourMinute(text: String): Pair<Int?, Int?> {
        val colonMatch = Regex("(\\d{1,2})[:.](\\d{2})\\s*(am|pm)?", RegexOption.IGNORE_CASE).find(text)
        if (colonMatch != null) {
            var hour = colonMatch.groupValues[1].toIntOrNull()
            val min = colonMatch.groupValues[2].toIntOrNull()
            val amPm = colonMatch.groupValues[3].lowercase()
            if (hour != null) {
                if (amPm == "pm" && hour < 12) hour += 12
                if (amPm == "am" && hour == 12) hour = 0
                return hour.coerceIn(0, 23) to (min ?: 0).coerceIn(0, 59)
            }
        }
        val bajeMatch = Regex("(\\d{1,2})\\s*(?:baje|o'clock|am|pm)", RegexOption.IGNORE_CASE).find(text)
        if (bajeMatch != null) {
            var hour = bajeMatch.groupValues[1].toIntOrNull()
            val lower = text.lowercase()
            if (hour != null) {
                if ((lower.contains("pm") || lower.contains("shaam") || lower.contains("raat")) && hour < 12) {
                    hour += 12
                }
                if ((lower.contains("am") || lower.contains("subah")) && hour == 12) {
                    hour = 0
                }
                return hour.coerceIn(0, 23) to 0
            }
        }
        return null to null
    }

    private fun parseTimerSeconds(text: String): Int? {
        val lower = text.lowercase()
        var totalSeconds = 0
        Regex("(\\d+)\\s*(?:hours?|hrs?|ghante|ghanta)").findAll(lower).forEach { m ->
            totalSeconds += (m.groupValues[1].toIntOrNull() ?: 0) * 3600
        }
        Regex("(\\d+)\\s*(?:minutes?|mins?|min|minute)").findAll(lower).forEach { m ->
            totalSeconds += (m.groupValues[1].toIntOrNull() ?: 0) * 60
        }
        Regex("(\\d+)\\s*(?:seconds?|secs?|sec|second)").findAll(lower).forEach { m ->
            totalSeconds += (m.groupValues[1].toIntOrNull() ?: 0)
        }
        if (totalSeconds > 0) return totalSeconds

        val bareNumber = Regex("\\b(\\d{1,3})\\b").find(lower)?.groupValues?.getOrNull(1)?.toIntOrNull()
        return bareNumber?.times(60)
    }

    private fun containsAny(text: String, vararg keywords: String): Boolean =
        keywords.any { text.contains(it) }
}
