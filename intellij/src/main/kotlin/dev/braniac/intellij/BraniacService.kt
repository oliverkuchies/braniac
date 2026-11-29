package dev.braniac.intellij

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.EditorFactoryEvent
import com.intellij.openapi.editor.event.EditorFactoryListener
import com.intellij.openapi.project.Project
import com.intellij.openapi.roots.ProjectRootManager
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.ide.ui.LafManagerListener
import com.intellij.ide.util.PropertiesComponent
import com.intellij.util.concurrency.AppExecutorUtil
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import java.util.UUID
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

@Service(Service.Level.PROJECT)
class BraniacService(private val project: Project) : Disposable {
    companion object {
        private const val FRESH_TOUR_MS = 10 * 60 * 1000L
        private const val ONBOARDING_DISMISSED = "braniac.onboardingDismissed"
        private const val ONBOARDING_OFFERED = "braniac.onboardingOffered"
        private const val HISTORY_SCOPE = "braniac.historyScope"

        fun getInstance(project: Project): BraniacService = project.service()
    }

    val controller = TourController(project, this)
    private val scheduler = AppExecutorUtil.getAppScheduledExecutorService()
    private val startedAt = System.currentTimeMillis()
    private val seen = mutableMapOf<Path, Long>()
    private val presenceId = UUID.randomUUID().toString().replace("-", "_")
    private val historyLock = Any()
    private var isHistoryRunning = false
    private var isHistoryQueued = false
    private var lastHistoryJson = ""

    var pluginStatus: String = "missing"
        private set

    private var historyJson: JsonArray = JsonArray()
    private var panel: GuidePanel? = null
    private var isEditingProfile = false
    private var pollFuture: ScheduledFuture<*>? = null
    private var pluginFuture: ScheduledFuture<*>? = null
    private var presenceFuture: ScheduledFuture<*>? = null
    var statusWidget: BraniacStatusBarWidget? = null

    init {
        refreshPlugin()
        refreshHistory()
        startSchedules()
        EditorFactory.getInstance().addEditorFactoryListener(
            object : EditorFactoryListener {
                override fun editorCreated(event: EditorFactoryEvent) {
                    controller.onEditorCreated(event.editor)
                }
            },
            this,
        )
        ApplicationManager.getApplication().messageBus.connect(this).subscribe(
            LafManagerListener.TOPIC,
            LafManagerListener { onTourChanged(false) },
        )
    }

    fun attachGuide(guide: GuidePanel) {
        panel = guide
    }

    fun detachGuide(guide: GuidePanel) {
        if (panel === guide) {
            panel = null
        }
    }

    fun showGuide() {
        val toolWindow = ToolWindowManager.getInstance(project).getToolWindow("Braniac") ?: return
        toolWindow.activate(null)
    }

    fun onGuideReady() {
        updateStatusBar()
        panel?.send(payload(), true)
    }

    fun onGuideMessage(text: String) {
        val message = try {
            JsonParser.parseString(text).asJsonObject
        } catch (_: Throwable) {
            return
        }
        when (message.str("type")) {
            "ready" -> onGuideReady()
            "command" -> when (message.str("command")) {
                "braniac.tour.next" -> controller.next()
                "braniac.tour.prev" -> controller.prev()
                "braniac.tour.end" -> controller.end(false)
            }

            "goto" -> message.int("index")?.let { controller.goTo(it) }
            "reveal" -> controller.revealCurrent()
            "revealExchange" -> message.str("id")?.let { controller.revealExchange(it) }
            "replay" -> {
                val sessionId = message.str("sessionId") ?: return
                val tourId = message.str("tourId") ?: return
                replay(sessionId, tourId)
            }

            "historyScope" -> {
                val scope = message.str("id")
                if (scope == "project" || scope == "all") {
                    PropertiesComponent.getInstance().setValue(HISTORY_SCOPE, scope)
                    onTourChanged(false)
                }
            }

            "refreshHistory" -> {
                refreshHistory()
                onTourChanged(false)
            }

            "openDiagram" -> message.str("source")?.let { source ->
                DiagramDialog(project, source).show()
            }

            "saveProfile" -> {
                val level = message.str("level") ?: return
                val goals = message.arr("goals") ?: JsonArray()
                BraniacProfile.save(level, goals, message.str("focus"))
                isEditingProfile = false
                onTourChanged(true)
                Messages.showInfoMessage(
                    project,
                    "Braniac saved your topics of interest. Claude sessions pick them up on the next tour or question.",
                    "Braniac",
                )
            }

            "skipOnboarding" -> {
                PropertiesComponent.getInstance().setValue(ONBOARDING_DISMISSED, "true")
                onTourChanged(true)
            }

            "editProfile" -> {
                isEditingProfile = true
                onTourChanged(true)
            }
            "cancelProfile" -> {
                isEditingProfile = false
                onTourChanged(true)
            }

            "installPlugin" -> Messages.showInfoMessage(
                project,
                "Install the Braniac plugin for Claude Code from a terminal:\n\n" +
                    "claude plugin marketplace add oliverkuchies/braniac\n" +
                    "claude plugin install braniac@braniac --scope user",
                "Braniac",
            )
        }
    }

    fun onTourChanged(scrollToTop: Boolean) {
        updateStatusBar()
        panel?.send(payload(), scrollToTop)
    }

    fun payload(): JsonObject {
        return controller.payload(
            profile = BraniacProfile.read(),
            onboardingDismissed = isOnboardingDismissed(),
            isEditingProfile = isEditingProfile,
            history = historyJson,
            historyScope = historyScope(),
            plugin = pluginStatus,
            theme = BraniacTheme.json(),
        )
    }

    fun editProfile() {
        isEditingProfile = true
        showGuide()
        onTourChanged(true)
    }

    fun pastTours(): List<HistoryChoice> = runCatching { HistoryStore.choices(project) }.getOrDefault(emptyList())

    fun replay(sessionId: String, tourId: String) {
        ApplicationManager.getApplication().executeOnPooledThread {
            val found = runCatching { HistoryStore.open(project, sessionId, tourId) }.getOrNull()
            ApplicationManager.getApplication().invokeLater {
                if (!project.isDisposed) {
                    if (found == null) {
                        Messages.showWarningDialog(project, "Braniac could not find that tour any more.", "Braniac")
                        refreshHistory()
                    } else {
                        controller.replay(found.first, found.second)
                    }
                }
            }
        }
    }

    fun refreshHistory() {
        synchronized(historyLock) {
            if (isHistoryRunning) {
                isHistoryQueued = true
                return
            }
            isHistoryRunning = true
        }
        ApplicationManager.getApplication().executeOnPooledThread {
            var shouldRepeat = false
            try {
                if (project.isDisposed) {
                    return@executeOnPooledThread
                }
                val next = runCatching { HistoryStore.load(project) }.getOrNull() ?: return@executeOnPooledThread
                val encoded = gson.toJson(next)
                if (encoded != lastHistoryJson) {
                    lastHistoryJson = encoded
                    ApplicationManager.getApplication().invokeLater {
                        if (!project.isDisposed) {
                            historyJson = next
                            onTourChanged(false)
                        }
                    }
                }
            } finally {
                synchronized(historyLock) {
                    isHistoryRunning = false
                    shouldRepeat = isHistoryQueued
                    isHistoryQueued = false
                }
            }
            if (shouldRepeat) {
                refreshHistory()
            }
        }
    }

    fun updateStatusBar() {
        statusWidget?.refresh()
    }

    fun statusText(): String = controller.statusText()

    fun shouldOfferOnboarding(): Boolean {
        val properties = PropertiesComponent.getInstance()
        if (properties.getBoolean(ONBOARDING_OFFERED, false)) {
            return false
        }
        if (properties.getBoolean(ONBOARDING_DISMISSED, false) || BraniacProfile.exists()) {
            return false
        }
        properties.setValue(ONBOARDING_OFFERED, "true")
        return true
    }

    override fun dispose() {
        pollFuture?.cancel(true)
        pluginFuture?.cancel(true)
        presenceFuture?.cancel(true)
        controller.dispose()
        try {
            Files.deleteIfExists(BraniacPaths.windows.resolve("$presenceId.json"))
        } catch (_: Throwable) {
            // Presence is best-effort.
        }
    }

    private fun startSchedules() {
        pollFuture = scheduler.scheduleWithFixedDelay(
            { runCatching { pollSessions() } },
            0,
            750,
            TimeUnit.MILLISECONDS,
        )
        pluginFuture = scheduler.scheduleWithFixedDelay(
            { runCatching { refreshPlugin() } },
            0,
            3,
            TimeUnit.SECONDS,
        )
        presenceFuture = scheduler.scheduleWithFixedDelay(
            { runCatching { beatPresence() } },
            0,
            30,
            TimeUnit.SECONDS,
        )
    }

    private fun pollSessions() {
        if (project.isDisposed) {
            return
        }
        val sessions = try {
            Files.list(BraniacPaths.sessions).use { stream ->
                stream.iterator().asSequence().mapNotNull { it.fileName?.toString() }.toList()
            }
        } catch (_: Throwable) {
            return
        }
        for (sessionId in sessions) {
            if (!isSafeId(sessionId)) {
                continue
            }
            checkFile(BraniacPaths.sessionFile(sessionId, "tour.json")) { element ->
                val tour = element as? JsonObject ?: return@checkFile
                refreshHistory()
                if ((tour.arr("steps")?.size() ?: 0) == 0) {
                    return@checkFile
                }
                val createdAt = tour.num("createdAt") ?: 0
                if (System.currentTimeMillis() - createdAt < FRESH_TOUR_MS && isForProject(tour)) {
                    ApplicationManager.getApplication().invokeLater {
                        if (!project.isDisposed) {
                            controller.start(tour)
                        }
                    }
                }
            }
            checkFile(BraniacPaths.sessionFile(sessionId, "answer.json")) { element ->
                val answer = element as? JsonObject ?: return@checkFile
                if ((answer.str("text") ?: "").isEmpty()) {
                    return@checkFile
                }
                if ((answer.num("at") ?: 0) < startedAt) {
                    return@checkFile
                }
                ApplicationManager.getApplication().invokeLater {
                    if (!project.isDisposed) {
                        controller.showAnswer(sessionId, answer)
                    }
                }
            }
        }
    }

    private fun checkFile(path: Path, handler: (com.google.gson.JsonElement) -> Unit) {
        val modified = try {
            Files.getLastModifiedTime(path).toMillis()
        } catch (_: Throwable) {
            return
        }
        if (seen[path] == modified) {
            return
        }
        val value = readElement(path) ?: return
        seen[path] = modified
        handler(value)
    }

    private fun refreshPlugin() {
        if (project.isDisposed) {
            return
        }
        ApplicationManager.getApplication().executeOnPooledThread {
            val next = try {
                ClaudePluginStatus.read(project)
            } catch (_: Throwable) {
                return@executeOnPooledThread
            }
            ApplicationManager.getApplication().invokeLater {
                if (!project.isDisposed && next != pluginStatus) {
                    pluginStatus = next
                    updateStatusBar()
                    panel?.sendPlugin(next)
                }
            }
        }
    }

    private fun beatPresence() {
        if (project.isDisposed) {
            return
        }
        val folders = JsonArray().apply {
            projectRoots().forEach { add(it.toString()) }
        }
        val body = JsonObject().apply {
            add("folders", folders)
            addProperty("at", System.currentTimeMillis())
        }
        try {
            writeJson(BraniacPaths.windows.resolve("$presenceId.json"), body)
        } catch (_: Throwable) {
            // Presence is best-effort.
        }
    }

    private fun projectRoots(): List<Path> {
        val roots = ProjectRootManager.getInstance(project).contentRoots.map { Paths.get(it.path) }
        return if (roots.isNotEmpty()) roots else listOfNotNull(project.basePath?.let { Paths.get(it) })
    }

    private fun isForProject(tour: JsonObject): Boolean {
        val roots = projectRoots()
        if (roots.isEmpty()) {
            return true
        }
        return tour.arr("steps")?.objects().orEmpty().any { step ->
            val file = step.str("file") ?: return@any false
            val path = try {
                Paths.get(file).toAbsolutePath().normalize()
            } catch (_: Throwable) {
                return@any false
            }
            roots.any { path.startsWith(it.toAbsolutePath().normalize()) }
        }
    }

    private fun isOnboardingDismissed(): Boolean {
        return PropertiesComponent.getInstance().getBoolean(ONBOARDING_DISMISSED, false)
    }

    private fun historyScope(): String {
        return PropertiesComponent.getInstance().getValue(HISTORY_SCOPE)?.takeIf { it == "all" } ?: "project"
    }
}
