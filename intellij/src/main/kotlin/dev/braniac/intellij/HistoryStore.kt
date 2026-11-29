package dev.braniac.intellij

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.intellij.openapi.project.Project
import com.intellij.openapi.roots.ProjectRootManager
import java.io.File
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

data class HistoryChoice(
    val sessionId: String,
    val tourId: String,
    private val label: String,
) {
    override fun toString(): String = label
}

private data class TourEntry(
    val tour: JsonObject,
    val sessionId: String,
    val id: String,
    val title: String,
    val createdAt: Long,
    val stepCount: Int,
    val sections: List<String>,
    val questionCount: Int,
)

object HistoryStore {
    private const val MAX_TITLE_LENGTH = 90
    private val wrapperTag = Regex("<[/]?(?:pasted_content|system-reminder|command-[\\w-]+|local-command-[\\w-]+)\\b[^>]*>")

    fun load(project: Project): JsonArray {
        val folders = folders(project)
        val sessionIds = try {
            Files.list(BraniacPaths.sessions).use { stream ->
                stream.iterator().asSequence().mapNotNull { it.fileName?.toString() }.toList()
            }
        } catch (_: Throwable) {
            return JsonArray()
        }

        val sessions = mutableListOf<JsonObject>()
        for (sessionId in sessionIds) {
            if (!isSafeId(sessionId)) {
                continue
            }
            val tours = toursOf(sessionId)
            if (tours.isEmpty()) {
                continue
            }
            val meta = readJson(BraniacPaths.sessionFile(sessionId, "session.json"))
            val byCwd = groupByCwd(tours, meta)
            for ((cwd, group) in byCwd) {
                val entries = group.map { toEntry(sessionId, it) }.sortedByDescending { it.createdAt }
                sessions.add(
                    toSession(sessionId, cwd, group, entries, meta, byCwd.size == 1, folders),
                )
            }
        }
        sessions.sortByDescending { it.num("updatedAt") ?: 0 }
        return JsonArray().apply { sessions.forEach { add(it) } }
    }

    fun open(project: Project, sessionId: String, tourId: String): Pair<JsonObject, JsonArray>? {
        if (!isSafeId(sessionId) || !isSafeId(tourId)) {
            return null
        }
        val tour = toursOf(sessionId).firstOrNull { it.str("id") == tourId } ?: return null
        val copy = tour.copyObject()
        copy.addProperty("sessionId", sessionId)
        return copy to exchangesOf(sessionId, tourId)
    }

    fun choices(project: Project): List<HistoryChoice> {
        val result = mutableListOf<HistoryChoice>()
        for (session in load(project).objects()) {
            if (session.bool("isInProject") != true) {
                continue
            }
            val sessionTitle = session.str("title") ?: "Claude session"
            for (tour in session.arr("tours")?.objects().orEmpty()) {
                val sessionId = tour.str("sessionId") ?: continue
                val tourId = tour.str("id") ?: continue
                val title = tour.str("title") ?: "Code tour"
                result.add(HistoryChoice(sessionId, tourId, "$sessionTitle — $title"))
            }
        }
        return result
    }

    private fun folders(project: Project): List<Path> {
        val roots = ProjectRootManager.getInstance(project).contentRoots.map { Paths.get(it.path) }
        if (roots.isNotEmpty()) {
            return roots
        }
        return listOfNotNull(project.basePath?.let { Paths.get(it) })
    }

    private fun groupByCwd(tours: List<JsonObject>, meta: JsonObject?): Map<String, List<JsonObject>> {
        val byCwd = linkedMapOf<String, MutableList<JsonObject>>()
        for (tour in tours) {
            val cwd = cwdOf(tour, meta) ?: ""
            byCwd.getOrPut(cwd) { mutableListOf() }.add(tour)
        }
        return byCwd
    }

    private fun cwdOf(tour: JsonObject, meta: JsonObject?): String? {
        val cwd = tour.str("cwd")?.takeIf { it.isNotBlank() } ?: meta?.str("cwd")
        return cwd?.takeIf { it.isNotBlank() }
    }

    private fun toEntry(sessionId: String, tour: JsonObject): TourEntry {
        val id = tour.str("id") ?: ""
        val exchanges = exchangesOf(sessionId, id)
        return TourEntry(
            tour = tour,
            sessionId = sessionId,
            id = id,
            title = tour.str("title")?.takeIf { it.isNotBlank() } ?: "Code tour",
            createdAt = tour.num("createdAt") ?: 0,
            stepCount = tour.arr("steps")?.size() ?: 0,
            sections = tour.arr("sections")?.objects()?.mapNotNull { it.str("title") } ?: emptyList(),
            questionCount = exchanges.objects().count { !it.str("question").isNullOrBlank() },
        )
    }

    private fun toSession(
        sessionId: String,
        cwd: String,
        group: List<JsonObject>,
        entries: List<TourEntry>,
        meta: JsonObject?,
        isOnlyCwd: Boolean,
        folders: List<Path>,
    ): JsonObject {
        val oldest = entries.lastOrNull()?.createdAt ?: 0
        val cwdPath = cwd.takeIf { it.isNotBlank() }?.let {
            try {
                Paths.get(it).toAbsolutePath().normalize()
            } catch (_: Throwable) {
                null
            }
        }
        val inProject = if (cwdPath != null) isInProject(cwdPath, folders) else group.any { hasFilesInProject(it, folders) }
        val title = (meta?.str("title")?.let { shortTitle(it) } ?: entries.lastOrNull()?.title) ?: "Code tour"
        val startedAt = if (isOnlyCwd) minOf(meta?.num("startedAt") ?: oldest, oldest) else oldest
        val updatedAt = entries.firstOrNull()?.createdAt ?: oldest

        return JsonObject().apply {
            addProperty("key", if (cwd.isNotBlank()) "$sessionId:$cwd" else sessionId)
            addProperty("sessionId", sessionId)
            if (cwd.isNotBlank()) {
                addProperty("cwd", cwd)
                addProperty("folder", folderLabel(cwdPath ?: Paths.get(cwd), folders))
            }
            addProperty("isInProject", inProject)
            addProperty("title", title)
            addProperty("startedAt", startedAt)
            addProperty("updatedAt", updatedAt)
            add(
                "tours",
                JsonArray().apply {
                    entries.forEach { entry ->
                        add(
                            JsonObject().apply {
                                addProperty("sessionId", entry.sessionId)
                                addProperty("id", entry.id)
                                addProperty("title", entry.title)
                                addProperty("createdAt", entry.createdAt)
                                addProperty("stepCount", entry.stepCount)
                                addProperty("questionCount", entry.questionCount)
                                add(
                                    "sections",
                                    JsonArray().apply { entry.sections.forEach { add(it) } },
                                )
                            },
                        )
                    }
                },
            )
        }
    }

    private fun toursOf(sessionId: String): List<JsonObject> {
        val files = mutableListOf(BraniacPaths.sessionFile(sessionId, "tour.json"))
        try {
            Files.list(BraniacPaths.sessions.resolve(sessionId).resolve("history")).use { stream ->
                stream.iterator().asSequence()
                    .map { it.fileName.toString() }
                    .filter { it.endsWith(".json") && !it.endsWith(".qa.json") }
                    .forEach { files.add(BraniacPaths.historyFile(sessionId, it)) }
            }
        } catch (_: Throwable) {
            // No history directory yet.
        }
        val byId = linkedMapOf<String, JsonObject>()
        for (file in files) {
            val tour = readJson(file) ?: continue
            if (!isValidTour(tour)) {
                continue
            }
            byId[tour.str("id") ?: continue] = tour
        }
        return byId.values.toList()
    }

    private fun exchangesOf(sessionId: String, tourId: String): JsonArray {
        if (!isSafeId(tourId)) {
            return JsonArray()
        }
        val saved = readElement(BraniacPaths.historyFile(sessionId, "$tourId.qa.json")) as? JsonArray
            ?: return JsonArray()
        val result = JsonArray()
        for (element in saved) {
            val exchange = element as? JsonObject ?: continue
            if (!exchange.str("id").isNullOrBlank() && (exchange.str("question") != null || exchange.str("answer") != null)) {
                result.add(exchange)
            }
        }
        return result
    }

    private fun isValidTour(tour: JsonObject): Boolean {
        return !tour.str("id").isNullOrBlank() &&
            tour.num("createdAt") != null &&
            (tour.arr("steps")?.size() ?: 0) > 0
    }

    private fun hasFilesInProject(tour: JsonObject, folders: List<Path>): Boolean {
        return tour.arr("steps")?.objects().orEmpty().any { step ->
            val file = step.str("file") ?: return@any false
            isFileInProject(file, folders)
        }
    }

    private fun isFileInProject(file: String, folders: List<Path>): Boolean {
        if (folders.isEmpty()) {
            return true
        }
        val path = try {
            Paths.get(file).toAbsolutePath().normalize()
        } catch (_: Throwable) {
            return false
        }
        return folders.any { path.startsWith(it.toAbsolutePath().normalize()) }
    }

    private fun isInProject(cwd: Path, folders: List<Path>): Boolean {
        if (folders.isEmpty()) {
            return true
        }
        return folders.any { cwd.startsWith(it.toAbsolutePath().normalize()) }
    }

    private fun folderLabel(cwd: Path, folders: List<Path>): String {
        for (folder in folders) {
            val normalized = folder.toAbsolutePath().normalize()
            if (cwd == normalized) {
                return folder.fileName?.toString() ?: folder.toString()
            }
            if (cwd.startsWith(normalized)) {
                val relative = normalized.relativize(cwd).toString().replace(File.separatorChar, '/')
                return if (folders.size > 1) "${folder.fileName}/$relative" else relative
            }
        }
        return cwd.toString().split('/', '\\').filter { it.isNotEmpty() }.takeLast(2).joinToString("/")
    }

    private fun shortTitle(text: String): String {
        val line = text.replace(wrapperTag, " ").replace(Regex("\\s+"), " ").trim()
        return if (line.length > MAX_TITLE_LENGTH) "${line.take(MAX_TITLE_LENGTH - 1)}…" else line
    }
}
