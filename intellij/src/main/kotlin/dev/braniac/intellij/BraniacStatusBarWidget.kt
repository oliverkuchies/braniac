package dev.braniac.intellij

import com.intellij.openapi.Disposable
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.StatusBar
import com.intellij.openapi.wm.StatusBarWidget
import com.intellij.openapi.wm.StatusBarWidgetFactory
import com.intellij.openapi.util.Disposer
import java.awt.Component
import java.awt.event.MouseEvent
import com.intellij.util.Consumer

class BraniacStatusBarWidgetFactory : StatusBarWidgetFactory {
    override fun getId(): String = BraniacStatusBarWidget.WIDGET_ID

    override fun getDisplayName(): String = "Braniac tour"

    override fun isAvailable(project: Project): Boolean = true

    override fun createWidget(project: Project): StatusBarWidget = BraniacStatusBarWidget(project)

    override fun disposeWidget(widget: StatusBarWidget) {
        Disposer.dispose(widget)
    }

    override fun canBeEnabledOn(statusBar: StatusBar): Boolean = true
}

class BraniacStatusBarWidget(private val project: Project) : StatusBarWidget, StatusBarWidget.TextPresentation, Disposable {
    companion object {
        const val WIDGET_ID = "braniac.tour"
    }

    private var statusBar: StatusBar? = null

    override fun ID(): String = WIDGET_ID

    override fun install(statusBar: StatusBar) {
        this.statusBar = statusBar
        BraniacService.getInstance(project).statusWidget = this
    }

    override fun dispose() {
        BraniacService.getInstance(project).statusWidget = null
        statusBar = null
    }

    override fun getPresentation(): StatusBarWidget.WidgetPresentation = this

    override fun getText(): String = BraniacService.getInstance(project).statusText()

    override fun getAlignment(): Float = Component.CENTER_ALIGNMENT

    override fun getTooltipText(): String = "Braniac: open the Guide"

    override fun getClickConsumer(): Consumer<MouseEvent>? {
        return Consumer { BraniacService.getInstance(project).showGuide() }
    }

    fun refresh() {
        statusBar?.updateWidget(WIDGET_ID)
    }
}
