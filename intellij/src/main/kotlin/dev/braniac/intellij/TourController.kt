package dev.braniac.intellij

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.intellij.icons.AllIcons
import com.intellij.openapi.actionSystem.AnAction
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.editor.Editor
import com.intellij.openapi.editor.EditorCustomElementRenderer
import com.intellij.openapi.editor.Inlay
import com.intellij.openapi.editor.ScrollType
import com.intellij.openapi.editor.colors.EditorFontType
import com.intellij.openapi.editor.markup.GutterIconRenderer
import com.intellij.openapi.editor.markup.HighlighterLayer
import com.intellij.openapi.editor.markup.HighlighterTargetArea
import com.intellij.openapi.editor.markup.LineMarkerRenderer
import com.intellij.openapi.editor.markup.RangeHighlighter
import com.intellij.openapi.editor.markup.TextAttributes
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.ui.JBColor
import java.awt.Color
import java.awt.Graphics
import java.awt.Rectangle
import javax.swing.Icon

data class StepChoice(val index: Int, private val label: String) {
    override fun toString(): String = label
}

private data class Focus(val file: String, val line: Int, val endLine: Int, val hint: String)

private data class SectionRun(
    val title: String,
    val kind: String,
    val summary: String?,
    val start: Int,
    var count: Int,
)

class TourController(
    private val project: Project,
    private val service: BraniacService,
) {
    private var tour: JsonObject? = null
    private var sessionId: String? = null
    private var index = 0
    private var isReplay = false
    private var sections: List<SectionRun> = emptyList()
    private var current: JsonObject? = null
    private var focus: Focus? = null
    private val exchanges = mutableListOf<JsonObject>()
    private val resolvedLines = mutableMapOf<Int, Int>()
    private var highlighter: RangeHighlighter? = null
    private var inlay: Inlay<*>? = null
    private var decoratedEditor: Editor? = null

    private val sectionKinds = setOf(
        "data", "api", "logic", "ui", "types", "tests", "tooling", "config", "docs", "other",
    )

    val isActive: Boolean get() = tour != null

    fun statusText(): String {
        val active = tour ?: return when (service.pluginStatus) {
            "missing" -> "Braniac: plugin missing"
            "disabled" -> "Braniac: plugin off"
            else -> "Braniac"
        }
        val total = active.arr("steps")?.size() ?: 0
        val section = sectionAt(index)?.title
        return "Braniac ${index + 1}/$total${section?.let { " · $it" } ?: ""}"
    }

    fun start(tour: JsonObject, isReplay: Boolean = false, saved: JsonArray? = null) {
        if (!isReplay && tour.str("id") == this.tour?.str("id")) {
            return
        }
        this.tour = tour.copyObject()
        this.sessionId = tour.str("sessionId") ?: this.sessionId
        this.isReplay = isReplay
        this.index = 0
        this.sections = sectionsOf(this.tour!!)
        this.exchanges.clear()
        this.resolvedLines.clear()
        saved?.objects()?.forEach { exchanges.add(restoreExchange(it)) }
        service.showGuide()
        goTo(0)
    }

    fun replay(tour: JsonObject, saved: JsonArray) {
        start(tour, true, saved)
    }

    fun goTo(requested: Int) {
        val active = tour ?: return
        val steps = active.arr("steps") ?: return
        if (steps.size() == 0) {
            return
        }
        index = requested.coerceIn(0, steps.size() - 1)
        val step = steps[index] as? JsonObject ?: return
        val file = step.str("file") ?: return
        val expected = ((step.int("line") ?: 1) - 1).coerceAtLeast(0)
        val editor = openFile(file, expected) ?: run {
            Messages.showWarningDialog(project, "Braniac can't open $file.", "Braniac")
            return
        }
        val document = editor.document
        val line = resolvedLines.getOrPut(index) { findStepLine(document, expected, step.str("code")) }
        val firstLine = step.int("line") ?: 1
        val span = step.int("endLine")?.let { it - firstLine }?.coerceAtLeast(0) ?: 0
        val endLine = (line + span).coerceAtMost(document.lineCount - 1)
        val title = stepTitle(step)
        val where = "${baseName(file)} · ${lineLabel(line, endLine)}"
        val section = sectionAt(index)
        val hint = "Step ${index + 1}/${steps.size()}${section?.let { " · ${it.title}" } ?: ""} · $title"

        current = step.copyObject().apply {
            addProperty("title", title)
            addProperty("where", where)
            addProperty("code", rangeCode(document, line, endLine))
            addProperty("language", languageOf(file))
        }
        focus = Focus(file, line, endLine, hint)
        decorate(editor, line, endLine, hint)
        editor.caretModel.moveToOffset(document.getLineStartOffset(line))
        editor.scrollingModel.scrollToCaret(ScrollType.CENTER)
        writePosition()
        service.onTourChanged(true)
    }

    fun next() {
        val active = tour ?: return
        val total = active.arr("steps")?.size() ?: 0
        if (index >= total - 1) {
            end(true)
            return
        }
        goTo(index + 1)
    }

    fun prev() {
        if (tour != null) {
            goTo(index - 1)
        }
    }

    fun end(complete: Boolean) {
        val finished = tour
        clearDecorations()
        tour = null
        current = null
        focus = null
        sections = emptyList()
        isReplay = false
        exchanges.clear()
        finished?.str("id")?.let { writeEnded(it) }
        service.onTourChanged(true)
        if (complete && finished != null) {
            val title = finished.str("title") ?: "the tour"
            Messages.showInfoMessage(project, "That's the whole tour of \"$title\".", "Braniac")
        }
    }

    fun ask() {
        val target = askTarget() ?: run {
            Messages.showWarningDialog(project, "Open a file or start a tour to ask about code.", "Braniac")
            return
        }
        val sid = sessionId ?: run {
            Messages.showWarningDialog(
                project,
                "No Claude Code session to ask yet. Start a tour with /braniac:tour in Claude Code first.",
                "Braniac",
            )
            return
        }
        val question = Messages.showInputDialog(
            project,
            "Ask Claude about ${baseName(target.file)}, ${lineLabel(target.line, target.endLine)}",
            "Ask Claude",
            Messages.getQuestionIcon(),
        )?.trim()
        if (question.isNullOrEmpty()) {
            return
        }

        val id = "question-${System.currentTimeMillis()}"
        val activeEditor = FileEditorManager.getInstance(project).selectedTextEditor
        val selectedFile = activeEditor?.let {
            com.intellij.openapi.fileEditor.FileDocumentManager.getInstance().getFile(it.document)
        }
        val selectedCode = activeEditor?.takeIf { selectedFile?.path == target.file }?.let {
            rangeCode(it.document, target.line, target.endLine)
        }
        val asked = JsonObject().apply {
            addProperty("id", id)
            tour?.str("id")?.let { addProperty("tourId", it) }
            addProperty("question", question)
            addProperty("file", target.file)
            addProperty("line", target.line + 1)
            addProperty("endLine", target.endLine + 1)
            tour?.let {
                addProperty("step", index + 1)
                addProperty("total", it.arr("steps")?.size() ?: 0)
            }
            (current?.str("code") ?: selectedCode)?.let { addProperty("code", it) }
            tour?.arr("steps")?.at(index)?.asJsonObject?.str("title")?.let { addProperty("stepTitle", it) }
            sectionAt(index)?.let { addProperty("section", it.title) }
            addProperty("askedAt", System.currentTimeMillis())
        }
        writeJson(BraniacPaths.sessionFile(sid, "question.json"), asked)
        exchanges.add(
            JsonObject().apply {
                addProperty("id", id)
                addProperty("question", question)
                addProperty("file", target.file)
                addProperty("line", target.line + 1)
                addProperty("endLine", target.endLine + 1)
                addProperty("isPending", true)
                addProperty("isStale", false)
            },
        )
        saveExchanges()
        service.showGuide()
        service.onTourChanged(false)
    }

    fun showAnswer(sessionId: String, answer: JsonObject) {
        if (this.sessionId != null && this.sessionId != sessionId) {
            return
        }
        this.sessionId = sessionId
        val text = answer.str("text") ?: return
        val pending = exchanges.indexOfLast { it.bool("isPending") == true }
        val file = answer.str("file") ?: focus?.file
        val line = answer.int("line") ?: focus?.line?.plus(1)
        val endLine = answer.int("endLine") ?: focus?.endLine?.plus(1)
        val target = if (pending >= 0) {
            exchanges[pending]
        } else {
            JsonObject().apply {
                addProperty("id", answer.str("id") ?: "answer-${System.currentTimeMillis()}")
                addProperty("isPending", false)
                addProperty("isStale", false)
                exchanges.add(this)
            }
        }
        target.addProperty("answer", text)
        target.addProperty("isPending", false)
        target.addProperty("isStale", false)
        file?.let { target.addProperty("file", it) }
        line?.let { target.addProperty("line", it) }
        endLine?.let { target.addProperty("endLine", it) }
        (answer.get("glossary") as? JsonArray)?.let { target.add("glossary", it) }
        saveExchanges()
        if (file != null && line != null) {
            revealRange(file, line, endLine, "💡 Claude answered")
        }
        service.onTourChanged(false)
    }

    fun onEditorCreated(editor: Editor) {
        val target = focus ?: return
        if (!editor.isDisposed) {
            val file = com.intellij.openapi.fileEditor.FileDocumentManager.getInstance().getFile(editor.document) ?: return
            if (file.path == target.file) {
                decorate(editor, target.line, target.endLine, target.hint)
            }
        }
    }

    fun revealCurrent() {
        val target = focus ?: return
        val editor = openFile(target.file, target.line) ?: return
        decorate(editor, target.line, target.endLine, target.hint)
        editor.caretModel.moveToOffset(editor.document.getLineStartOffset(target.line))
        editor.scrollingModel.scrollToCaret(ScrollType.CENTER)
    }

    fun revealExchange(id: String) {
        val exchange = exchanges.firstOrNull { it.str("id") == id } ?: return
        val file = exchange.str("file") ?: return
        val line = exchange.int("line") ?: return
        val hint = if (exchange.str("answer") != null) "💡 Claude answered" else "💬 Your question"
        revealRange(file, line, exchange.int("endLine"), hint)
    }

    fun stepChoices(): List<StepChoice> {
        val active = tour ?: return emptyList()
        return active.arr("steps")?.objects().orEmpty().mapIndexed { i, step ->
            val marker = if (i == index) "→ " else "${i + 1}. "
            StepChoice(i, "$marker${stepTitle(step)}")
        }
    }

    fun payload(
        profile: com.google.gson.JsonElement?,
        onboardingDismissed: Boolean,
        isEditingProfile: Boolean,
        history: JsonArray,
        historyScope: String,
        plugin: String,
        theme: JsonObject,
    ): JsonObject {
        return JsonObject().apply {
            tour?.let { add("tour", it) }
            addProperty("index", index)
            current?.let { add("current", it) }
            addProperty("isReplay", isReplay)
            add("exchanges", JsonArray().apply { exchanges.forEach { add(it) } })
            addProperty("canAsk", canAsk())
            addProperty("askContext", askContext())
            add("profile", jsonOrNull(profile))
            addProperty("onboardingDismissed", onboardingDismissed)
            addProperty("isEditingProfile", isEditingProfile)
            add("history", history)
            addProperty("historyScope", historyScope)
            addProperty("plugin", plugin)
            add("theme", theme)
        }
    }

    fun dispose() {
        clearDecorations()
    }

    private fun canAsk(): Boolean = askTarget() != null && sessionId != null

    private fun askContext(): String {
        val target = askTarget() ?: return "Open a file or start a tour to ask about code"
        return "Asking about ${baseName(target.file)}, ${lineLabel(target.line, target.endLine)}"
    }

    private fun askTarget(): Focus? {
        focus?.let { return it }
        val editor = FileEditorManager.getInstance(project).selectedTextEditor ?: return null
        val file = com.intellij.openapi.fileEditor.FileDocumentManager.getInstance().getFile(editor.document) ?: return null
        val start = editor.document.getLineNumber(editor.selectionModel.selectionStart)
        val end = editor.document.getLineNumber(editor.selectionModel.selectionEnd)
        return Focus(file.path, start, end.coerceAtLeast(start), "")
    }

    private fun restoreExchange(saved: JsonObject): JsonObject {
        return JsonObject().apply {
            addProperty("id", saved.str("id") ?: "")
            saved.str("question")?.let { addProperty("question", it) }
            saved.str("answer")?.let { addProperty("answer", it) }
            saved.str("file")?.let { addProperty("file", it) }
            saved.int("line")?.let { addProperty("line", it) }
            saved.int("endLine")?.let { addProperty("endLine", it) }
            (saved.get("glossary") as? JsonArray)?.let { add("glossary", it) }
            addProperty("isPending", false)
            addProperty("isStale", saved.str("answer") == null)
        }
    }

    private fun saveExchanges() {
        val active = tour ?: return
        val sid = sessionId ?: return
        val tourId = active.str("id") ?: return
        if (!isSafeId(tourId) || !isSafeId(sid) || exchanges.isEmpty()) {
            return
        }
        val saved = JsonArray()
        for (exchange in exchanges) {
            saved.add(
                JsonObject().apply {
                    exchange.str("id")?.let { addProperty("id", it) }
                    exchange.str("question")?.let { addProperty("question", it) }
                    exchange.str("answer")?.let { addProperty("answer", it) }
                    exchange.str("file")?.let { addProperty("file", it) }
                    exchange.int("line")?.let { addProperty("line", it) }
                    exchange.int("endLine")?.let { addProperty("endLine", it) }
                    (exchange.get("glossary") as? JsonArray)?.let { add("glossary", it) }
                },
            )
        }
        try {
            writeJson(BraniacPaths.historyFile(sid, "$tourId.qa.json"), saved)
            service.refreshHistory()
        } catch (_: Throwable) {
            // A failed save must not interrupt the tour.
        }
    }

    private fun writePosition() {
        val active = tour ?: return
        val sid = sessionId ?: return
        val step = active.arr("steps")?.at(index)?.asJsonObject ?: return
        val target = current ?: return
        val section = sectionAt(index)
        val position = JsonObject().apply {
            addProperty("tourId", active.str("id") ?: "")
            addProperty("step", index + 1)
            addProperty("total", active.arr("steps")?.size() ?: 0)
            addProperty("file", step.str("file") ?: "")
            addProperty("line", (focus?.line ?: 0) + 1)
            addProperty("endLine", (focus?.endLine ?: 0) + 1)
            addProperty("code", target.str("code") ?: "")
            step.str("title")?.let { addProperty("title", it) }
            section?.let { addProperty("section", it.title) }
            addProperty("updatedAt", System.currentTimeMillis())
        }
        try {
            writeJson(BraniacPaths.sessionFile(sid, "position.json"), position)
        } catch (_: Throwable) {
            // Position updates are best-effort.
        }
    }

    private fun writeEnded(tourId: String) {
        val sid = sessionId ?: return
        val ended = JsonObject().apply {
            addProperty("tourId", tourId)
            addProperty("ended", true)
            addProperty("updatedAt", System.currentTimeMillis())
        }
        try {
            writeJson(BraniacPaths.sessionFile(sid, "position.json"), ended)
        } catch (_: Throwable) {
            // Position updates are best-effort.
        }
    }

    private fun openFile(file: String, line: Int): Editor? {
        val virtualFile = LocalFileSystem.getInstance().refreshAndFindFileByPath(file) ?: return null
        val descriptor = OpenFileDescriptor(project, virtualFile, line, 0)
        val editor = FileEditorManager.getInstance(project).openTextEditor(descriptor, true) ?: return null
        val target = line.coerceIn(0, (editor.document.lineCount - 1).coerceAtLeast(0))
        editor.caretModel.moveToOffset(editor.document.getLineStartOffset(target))
        return editor
    }

    private fun findStepLine(document: com.intellij.openapi.editor.Document, expected: Int, code: String?): Int {
        val last = document.lineCount - 1
        val start = expected.coerceIn(0, last)
        val target = code?.trim().orEmpty()
        if (target.isEmpty() || lineText(document, start).trim() == target) {
            return start
        }
        for (distance in 1..40) {
            val above = start - distance
            if (above >= 0 && lineText(document, above).trim() == target) {
                return above
            }
            val below = start + distance
            if (below <= last && lineText(document, below).trim() == target) {
                return below
            }
        }
        return start
    }

    private fun lineText(document: com.intellij.openapi.editor.Document, line: Int): String {
        val start = document.getLineStartOffset(line)
        val end = document.getLineEndOffset(line)
        return document.charsSequence.subSequence(start, end).toString()
    }

    private fun rangeCode(document: com.intellij.openapi.editor.Document, line: Int, endLine: Int): String {
        val last = minOf(endLine, line + 59, document.lineCount - 1)
        val lines = (line..last).map { lineText(document, it) }
        val indent = lines.filter { it.isNotBlank() }
            .map { it.length - it.trimStart().length }
            .minOrNull() ?: 0
        return lines.joinToString("\n") { it.drop(minOf(indent, it.length)).trimEnd() }.trimEnd()
    }

    private fun decorate(editor: Editor, line: Int, endLine: Int, hint: String) {
        clearDecorations()
        val document = editor.document
        if (line < 0 || line >= document.lineCount) {
            return
        }
        val last = endLine.coerceIn(line, document.lineCount - 1)
        val startOffset = document.getLineStartOffset(line)
        val endOffset = document.getLineEndOffset(last)
        val attributes = TextAttributes().apply {
            backgroundColor = if (!JBColor.isBright()) Color(250, 204, 21, 26) else Color(250, 204, 21, 48)
            effectType = null
        }
        val h = editor.markupModel.addRangeHighlighter(
            startOffset,
            endOffset,
            HighlighterLayer.SELECTION - 1,
            attributes,
            HighlighterTargetArea.LINES_IN_RANGE,
        )
        h.lineMarkerRenderer = object : LineMarkerRenderer {
            override fun paint(editor: Editor, g: Graphics, r: Rectangle) {
                g.color = JBColor(0xFACC15, 0xC99700)
                g.fillRect(r.x, r.y, 3, r.height)
            }
        }
        h.gutterIconRenderer = object : GutterIconRenderer() {
            override fun getIcon(): Icon = AllIcons.Nodes.Bookmark
            override fun getTooltipText(): String = hint
            override fun getAlignment(): GutterIconRenderer.Alignment = GutterIconRenderer.Alignment.LEFT
            override fun getClickAction(): AnAction = object : AnAction() {
                override fun actionPerformed(e: AnActionEvent) {
                    service.showGuide()
                }
            }

            override fun equals(other: Any?): Boolean = other === this
            override fun hashCode(): Int = System.identityHashCode(this)
        }
        highlighter = h

        inlay = editor.inlayModel.addAfterLineEndElement(
            endOffset,
            true,
            object : EditorCustomElementRenderer {
                override fun calcWidthInPixels(inlay: Inlay<*>): Int {
                    val metrics = editor.contentComponent.getFontMetrics(editor.colorsScheme.getFont(EditorFontType.ITALIC))
                    return metrics.stringWidth(hint) + 28
                }

                override fun paint(inlay: Inlay<*>, g: Graphics, targetRegion: Rectangle, textAttributes: TextAttributes) {
                    g.color = JBColor(0x8A8F98, 0x6C707E)
                    g.font = editor.colorsScheme.getFont(EditorFontType.ITALIC)
                    val metrics = g.fontMetrics
                    val x = targetRegion.x + 14
                    val y = targetRegion.y + (targetRegion.height - metrics.height) / 2 + metrics.ascent
                    g.drawString(hint, x, y)
                }
            },
        )
        decoratedEditor = editor
    }

    private fun clearDecorations() {
        highlighter?.let { h ->
            try {
                decoratedEditor?.markupModel?.removeHighlighter(h)
            } catch (_: Throwable) {
                // The editor may already be disposed.
            }
        }
        try {
            inlay?.dispose()
        } catch (_: Throwable) {
            // The editor may already be disposed.
        }
        highlighter = null
        inlay = null
        decoratedEditor = null
    }

    private fun revealRange(file: String, line1: Int, endLine1: Int?, hint: String) {
        val line = (line1 - 1).coerceAtLeast(0)
        val editor = openFile(file, line) ?: return
        val end = ((endLine1 ?: line1) - 1).coerceAtLeast(line).coerceAtMost(editor.document.lineCount - 1)
        focus = Focus(file, line, end, hint)
        decorate(editor, line, end, hint)
        editor.caretModel.moveToOffset(editor.document.getLineStartOffset(line))
        editor.scrollingModel.scrollToCaret(ScrollType.CENTER)
        service.onTourChanged(false)
    }

    private fun sectionsOf(tour: JsonObject): List<SectionRun> {
        val defined = tour.arr("sections") ?: return emptyList()
        val steps = tour.arr("steps") ?: return emptyList()
        if (defined.size() == 0) {
            return emptyList()
        }
        val runs = mutableListOf<SectionRun>()
        steps.objects().forEachIndexed { i, step ->
            val sectionIndex = step.int("section")
            val section = sectionIndex?.let { defined.at(it)?.asJsonObject }
            val title = section?.str("title")?.trim()?.takeIf { it.isNotEmpty() } ?: "Other"
            val previous = steps.objects().getOrNull(i - 1)?.int("section")
            val last = runs.lastOrNull()
            if (last != null && previous == sectionIndex) {
                last.count += 1
            } else {
                val kind = section?.str("kind")?.takeIf { it in sectionKinds } ?: "other"
                runs.add(SectionRun(title, kind, section?.str("summary"), i, 1))
            }
        }
        return runs
    }

    private fun sectionAt(at: Int): SectionRun? {
        return sections.firstOrNull { at >= it.start && at < it.start + it.count }
    }

    private fun stepTitle(step: JsonObject): String {
        return step.str("title") ?: baseName(step.str("file") ?: "")
    }

    private fun baseName(file: String): String {
        return file.split('/', '\\').filter { it.isNotEmpty() }.lastOrNull() ?: file
    }

    private fun lineLabel(start: Int, end: Int): String {
        return if (end > start) "lines ${start + 1}–${end + 1}" else "line ${start + 1}"
    }

    private fun languageOf(file: String): String {
        return when (val extension = file.substringAfterLast('.', "").lowercase()) {
            "ts", "tsx" -> "typescript"
            "js", "jsx", "mjs", "cjs" -> "javascript"
            "kt", "kts" -> "kotlin"
            "py" -> "python"
            "sh", "bash", "zsh" -> "bash"
            "rb" -> "ruby"
            "rs" -> "rust"
            "cs" -> "csharp"
            "yml" -> "yaml"
            "htm", "html" -> "xml"
            "md" -> "markdown"
            else -> extension
        }
    }
}
