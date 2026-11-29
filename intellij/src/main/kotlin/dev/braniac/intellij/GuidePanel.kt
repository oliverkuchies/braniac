package dev.braniac.intellij

import com.google.gson.JsonObject
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.ui.components.JBLabel
import com.intellij.ui.jcef.JBCefApp
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefLoadHandlerAdapter
import java.awt.BorderLayout
import javax.swing.JComponent
import javax.swing.JPanel

class GuidePanel(private val project: Project) : Disposable {
    private val service = BraniacService.getInstance(project)
    private val browser: JBCefBrowser? = if (JBCefApp.isSupported()) JBCefBrowser() else null
    private var query: JBCefJSQuery? = null
    private var isBridgeReady = false

    val component: JComponent

    init {
        val active = browser
        if (active == null) {
            component = JBLabel("Braniac needs the JCEF browser, which is not available in this IDE runtime.")
        } else {
            component = JPanel(BorderLayout()).apply {
                add(active.component, BorderLayout.CENTER)
            }
            val jsQuery = JBCefJSQuery.create(active as JBCefBrowserBase)
            jsQuery.addHandler { text ->
                ApplicationManager.getApplication().invokeLater { service.onGuideMessage(text) }
                null
            }
            query = jsQuery
            active.jbCefClient.addLoadHandler(
                object : CefLoadHandlerAdapter() {
                    override fun onLoadEnd(browser: CefBrowser?, frame: CefFrame?, httpStatusCode: Int) {
                        if (frame?.isMain == true) {
                            ApplicationManager.getApplication().invokeLater { activateBridge() }
                        }
                    }
                },
                active.cefBrowser,
            )
            active.loadHTML(WebAssets.guideHtml(), WebAssets.baseUrl())
        }
    }

    fun send(payload: JsonObject, scrollToTop: Boolean) {
        if (!isBridgeReady) {
            return
        }
        post(
            JsonObject().apply {
                addProperty("type", "braniacState")
                add("payload", payload)
                addProperty("scrollToTop", scrollToTop)
            },
        )
    }

    fun sendPlugin(plugin: String) {
        if (!isBridgeReady) {
            return
        }
        post(
            JsonObject().apply {
                addProperty("type", "braniacPlugin")
                addProperty("plugin", plugin)
            },
        )
    }

    fun sendDiagram(source: String) {
        if (!isBridgeReady) {
            return
        }
        post(
            JsonObject().apply {
                addProperty("type", "braniacDiagram")
                addProperty("source", source)
                add("theme", BraniacTheme.json())
            },
        )
    }

    private fun activateBridge() {
        if (isBridgeReady) {
            return
        }
        val jsQuery = query ?: return
        isBridgeReady = true
        val js = "window.__braniacQuery = function(text) { ${jsQuery.inject("text")} }; window.__braniacActivate();"
        browser?.cefBrowser?.executeJavaScript(js, browser.cefBrowser.url ?: "", 0)
    }

    private fun post(message: JsonObject) {
        val json = gson.toJson(message)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        browser?.cefBrowser?.executeJavaScript("window.postMessage($json, '*');", "", 0)
    }

    override fun dispose() {
        service.detachGuide(this)
        query?.dispose()
        query = null
        browser?.dispose()
    }
}
