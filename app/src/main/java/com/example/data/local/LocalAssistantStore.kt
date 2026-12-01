package com.example.data.local

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.example.domain.model.ActivityLogItem
import com.example.domain.model.ChatMessage
import com.example.domain.model.IntentType
import com.example.domain.model.LocalNote
import com.example.domain.model.RoutingTarget
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

private val Context.localAssistantDataStore by preferencesDataStore(name = "golu_local_assistant")

@JsonClass(generateAdapter = true)
data class PersistedLocalNote(
    val id: String,
    val content: String,
    val createdAt: Long,
)

@JsonClass(generateAdapter = true)
data class PersistedLocalNoteList(
    val items: List<PersistedLocalNote> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PersistedChatMessage(
    val id: String,
    val isFromUser: Boolean,
    val text: String,
    val timestamp: Long,
    val routingTarget: String? = null,
    val intentType: String? = null,
    val isError: Boolean = false,
)

@JsonClass(generateAdapter = true)
data class PersistedChatList(
    val items: List<PersistedChatMessage> = emptyList(),
)

@JsonClass(generateAdapter = true)
data class PersistedActivityItem(
    val id: String,
    val title: String,
    val subtitle: String,
    val source: String,
    val timestamp: Long,
)

@JsonClass(generateAdapter = true)
data class PersistedActivityList(
    val items: List<PersistedActivityItem> = emptyList(),
)

/**
 * Device-local persistence for Offline Notes, Chat History (across Online <-> Offline switches & restarts),
 * and Offline Command / Activity History using Jetpack DataStore.
 */
class LocalAssistantStore(
    context: Context,
    moshi: Moshi = Moshi.Builder().addLast(KotlinJsonAdapterFactory()).build(),
) {
    private val appContext = context.applicationContext
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lock = Any()

    private val noteListAdapter = moshi.adapter(PersistedLocalNoteList::class.java)
    private val chatListAdapter = moshi.adapter(PersistedChatList::class.java)
    private val activityListAdapter = moshi.adapter(PersistedActivityList::class.java)

    private object Keys {
        val LOCAL_NOTES = stringPreferencesKey("local_notes_json")
        val CHAT_MESSAGES = stringPreferencesKey("chat_messages_json")
        val ACTIVITY_HISTORY = stringPreferencesKey("activity_history_json")
    }

    private var cachedNotes: MutableList<LocalNote> = mutableListOf()
    private var notesInitialized = false

    suspend fun loadNotes(): List<LocalNote> {
        val prefs = appContext.localAssistantDataStore.data.first()
        val raw = prefs[Keys.LOCAL_NOTES]
        val parsed =
            if (raw.isNullOrBlank()) emptyList()
            else {
                runCatching { noteListAdapter.fromJson(raw)?.items.orEmpty() }
                    .getOrDefault(emptyList())
                    .map { LocalNote(id = it.id, content = it.content, createdAt = it.createdAt) }
            }
        synchronized(lock) {
            if (!notesInitialized) {
                cachedNotes = parsed.toMutableList()
                notesInitialized = true
            }
            return cachedNotes.toList()
        }
    }

    fun saveNote(content: String): LocalNote {
        val clean = content.trim()
        val note = LocalNote(id = UUID.randomUUID().toString(), content = clean)
        val snapshot =
            synchronized(lock) {
                cachedNotes.add(0, note)
                if (cachedNotes.size > 100) {
                    cachedNotes = cachedNotes.take(100).toMutableList()
                }
                notesInitialized = true
                cachedNotes.toList()
            }
        persistNotesAsync(snapshot)
        return note
    }

    fun getNotesSnapshot(): List<LocalNote> =
        synchronized(lock) { cachedNotes.toList() }

    fun searchNotes(query: String): List<LocalNote> {
        val needle = query.trim().lowercase()
        val all = getNotesSnapshot()
        if (needle.isBlank()) return all
        return all.filter { it.content.lowercase().contains(needle) }
    }

    suspend fun clearNotes() {
        synchronized(lock) {
            cachedNotes.clear()
            notesInitialized = true
        }
        appContext.localAssistantDataStore.edit { it.remove(Keys.LOCAL_NOTES) }
    }

    private fun persistNotesAsync(items: List<LocalNote>) {
        val json =
            noteListAdapter.toJson(
                PersistedLocalNoteList(
                    items.map { PersistedLocalNote(it.id, it.content, it.createdAt) }
                )
            )
        ioScope.launch {
            runCatching {
                appContext.localAssistantDataStore.edit { it[Keys.LOCAL_NOTES] = json }
            }
        }
    }

    suspend fun loadChatHistory(): List<ChatMessage> {
        val prefs = appContext.localAssistantDataStore.data.first()
        val raw = prefs[Keys.CHAT_MESSAGES] ?: return emptyList()
        return runCatching {
            chatListAdapter.fromJson(raw)?.items.orEmpty().map { item ->
                ChatMessage(
                    id = item.id,
                    isFromUser = item.isFromUser,
                    text = item.text,
                    timestamp = item.timestamp,
                    routingTarget =
                        item.routingTarget?.let { name ->
                            RoutingTarget.entries.firstOrNull { it.name == name }
                        },
                    intentType =
                        item.intentType?.let { name ->
                            IntentType.entries.firstOrNull { it.name == name }
                        },
                    isError = item.isError,
                )
            }
        }.getOrDefault(emptyList())
    }

    suspend fun saveChatHistory(messages: List<ChatMessage>) {
        val capped = messages.takeLast(100)
        val json =
            chatListAdapter.toJson(
                PersistedChatList(
                    capped.map { msg ->
                        PersistedChatMessage(
                            id = msg.id,
                            isFromUser = msg.isFromUser,
                            text = msg.text,
                            timestamp = msg.timestamp,
                            routingTarget = msg.routingTarget?.name,
                            intentType = msg.intentType?.name,
                            isError = msg.isError,
                        )
                    }
                )
            )
        appContext.localAssistantDataStore.edit { it[Keys.CHAT_MESSAGES] = json }
    }

    suspend fun clearChatHistory() {
        appContext.localAssistantDataStore.edit { it.remove(Keys.CHAT_MESSAGES) }
    }

    suspend fun loadActivityHistory(): List<ActivityLogItem> {
        val prefs = appContext.localAssistantDataStore.data.first()
        val raw = prefs[Keys.ACTIVITY_HISTORY] ?: return emptyList()
        return runCatching {
            activityListAdapter.fromJson(raw)?.items.orEmpty().map { item ->
                ActivityLogItem(
                    id = item.id,
                    title = item.title,
                    subtitle = item.subtitle,
                    source =
                        RoutingTarget.entries.firstOrNull { it.name == item.source }
                            ?: RoutingTarget.OFFLINE_ENGINE,
                    timestamp = item.timestamp,
                )
            }
        }.getOrDefault(emptyList())
    }

    suspend fun saveActivityHistory(items: List<ActivityLogItem>) {
        val capped = items.take(80)
        val json =
            activityListAdapter.toJson(
                PersistedActivityList(
                    capped.map { act ->
                        PersistedActivityItem(
                            id = act.id,
                            title = act.title,
                            subtitle = act.subtitle,
                            source = act.source.name,
                            timestamp = act.timestamp,
                        )
                    }
                )
            )
        appContext.localAssistantDataStore.edit { it[Keys.ACTIVITY_HISTORY] = json }
    }

    suspend fun clearActivityHistory() {
        appContext.localAssistantDataStore.edit { it.remove(Keys.ACTIVITY_HISTORY) }
    }
}
