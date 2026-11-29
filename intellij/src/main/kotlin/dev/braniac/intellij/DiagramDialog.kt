package dev.braniac.intellij

import com.google.gson.JsonObject
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.DialogWrapper
import com.intellij.ui.jcef.JBCefApp
import com.intellij.ui.jcef.JBCefBrowser
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefLoadHandlerAdapter
import java.awt.BorderLayout
import java.awt.Dimension
import javax.swing.JComponent
import javax.swing.JLabel
import javax.swing.JPanel

class DiagramDialog(project: Project, private val source: String) : DialogWrapper(project) {
    private val browser: JBCefBrowser? = if (JBCefApp.isSupported()) JBCefBrowser() else null

    init {
        title = "Braniac diagram"
        init()
        val active = browser
        if (active != null) {
            active.jbCefClient.addLoadHandler(
                object : CefLoadHandlerAdapter() {
                    override fun onLoadEnd(browser: CefBrowser?, frame: CefFrame?, httpStatusCode: Int) {
                        if (frame?.isMain == true) {
                            sendDiagram()
                        }
                    }
                },
                active.cefBrowser,
            )
            active.loadHTML(WebAssets.guideHtml(), WebAssets.baseUrl())
        }
    }

    override fun createCenterPanel(): JComponent {
        val active = browser
        return if (active == null) {
            JLabel("Braniac needs the JCEF browser, which is not available in this IDE runtime.")
        } else {
            JPanel(BorderLayout()).apply {
                preferredSize = Dimension(960, 640)
                add(active.component, BorderLayout.CENTER)
            }
        }
    }

    override fun dispose() {
        browser?.dispose()
        super.dispose()
    }

    private fun sendDiagram() {
        val message = JsonObject().apply {
            addProperty("type", "braniacDiagram")
            addProperty("source", source)
            add("theme", BraniacTheme.json())
        }
        val json = gson.toJson(message)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        browser?.cefBrowser?.executeJavaScript("window.postMessage($json, '*');", "", 0)
    }
}
