package dev.braniac.intellij

import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.ui.content.ContentFactory

class GuideToolWindowFactory : ToolWindowFactory, DumbAware {
    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val panel = GuidePanel(project)
        val content = ContentFactory.getInstance().createContent(panel.component, "Guide", false)
        content.setDisposer(panel)
        toolWindow.contentManager.addContent(content)
        BraniacService.getInstance(project).attachGuide(panel)
    }
}
