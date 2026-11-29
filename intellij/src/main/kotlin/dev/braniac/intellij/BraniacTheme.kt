package dev.braniac.intellij

import com.google.gson.JsonObject
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.openapi.editor.colors.EditorFontType
import com.intellij.ui.JBColor
import com.intellij.util.ui.UIUtil
import java.awt.Color
import java.awt.Font

object BraniacTheme {
    private fun css(color: Color): String {
        return if (color.alpha == 255) {
            "#%02x%02x%02x".format(color.red, color.green, color.blue)
        } else {
            "rgba(${color.red}, ${color.green}, ${color.blue}, ${color.alpha / 255.0})"
        }
    }

    private fun pick(dark: Int, light: Int, isDark: Boolean): Color {
        return Color(if (isDark) dark else light)
    }

    private fun fonts(font: Font): String {
        return "\"${font.family}\", \"Segoe UI\", \"Helvetica Neue\", sans-serif"
    }

    fun json(): JsonObject {
        val isDark = !JBColor.isBright()
        val scheme = EditorColorsManager.getInstance().globalScheme
        val labelFont = UIUtil.getLabelFont()
        val editorFont = scheme.getFont(EditorFontType.PLAIN)
        val panel = UIUtil.getPanelBackground()
        val foreground = UIUtil.getLabelForeground()
        val border = JBColor.border()
        val description = pick(0x9DA0A8, 0x6C707E, isDark)
        val link = pick(0x6BA6FF, 0x2F6FEB, isDark)
        val widget = pick(0x2B2D30, 0xFFFFFF, isDark)
        val codeBlock = pick(0x1E1F22, 0xF4F5F7, isDark)
        val hover = pick(0x2E436E, 0xE9ECF5, isDark)
        val selected = pick(0x2E436E, 0xD4E2FF, isDark)
        val button = pick(0x3574F0, 0x3574F0, isDark)
        val buttonHover = pick(0x366EE0, 0x2B63D9, isDark)
        val secondary = pick(0x3C3F41, 0xEBECF0, isDark)
        val secondaryHover = pick(0x4A4D4F, 0xDFE1E5, isDark)
        val input = pick(0x1E1F22, 0xFFFFFF, isDark)
        val focus = pick(0x3574F0, 0x3574F0, isDark)
        val error = pick(0xFF6B68, 0xD93025, isDark)
        val warning = pick(0xE8B84A, 0xB07D00, isDark)
        val hoverWidget = pick(0x3C3F41, 0xF7F8FA, isDark)
        val quote = pick(0x2B2D30, 0xF4F5F7, isDark)

        val variables = linkedMapOf(
            "--vscode-font-family" to fonts(labelFont),
            "--vscode-font-size" to "${labelFont.size}px",
            "--vscode-editor-font-family" to fonts(editorFont),
            "--vscode-editor-font-size" to "${editorFont.size}px",
            "--vscode-foreground" to css(foreground),
            "--vscode-descriptionForeground" to css(description),
            "--vscode-sideBar-background" to css(panel),
            "--vscode-editor-background" to css(scheme.defaultBackground),
            "--vscode-editorWidget-background" to css(widget),
            "--vscode-editorWidget-border" to css(border),
            "--vscode-textCodeBlock-background" to css(codeBlock),
            "--vscode-textLink-foreground" to css(link),
            "--vscode-textBlockQuote-background" to css(quote),
            "--vscode-button-background" to css(button),
            "--vscode-button-foreground" to css(Color.WHITE),
            "--vscode-button-hoverBackground" to css(buttonHover),
            "--vscode-button-border" to css(Color(0, 0, 0, 0)),
            "--vscode-button-secondaryBackground" to css(secondary),
            "--vscode-button-secondaryForeground" to css(foreground),
            "--vscode-button-secondaryHoverBackground" to css(secondaryHover),
            "--vscode-input-background" to css(input),
            "--vscode-input-foreground" to css(foreground),
            "--vscode-input-border" to css(border),
            "--vscode-focusBorder" to css(focus),
            "--vscode-list-hoverBackground" to css(hover),
            "--vscode-list-activeSelectionBackground" to css(selected),
            "--vscode-list-activeSelectionForeground" to css(foreground),
            "--vscode-progressBar-background" to css(link),
            "--vscode-badge-background" to css(link),
            "--vscode-badge-foreground" to css(Color.WHITE),
            "--vscode-editor-hoverHighlightBackground" to css(hover),
            "--vscode-editorHoverWidget-background" to css(hoverWidget),
            "--vscode-editorHoverWidget-foreground" to css(foreground),
            "--vscode-editorHoverWidget-border" to css(border),
            "--vscode-errorForeground" to css(error),
            "--vscode-editorWarning-foreground" to css(warning),
            "--vscode-charts-blue" to css(pick(0x4A88F7, 0x2F6FEB, isDark)),
            "--vscode-charts-green" to css(pick(0x62B543, 0x1F8A3B, isDark)),
            "--vscode-charts-orange" to css(pick(0xE0883A, 0xB35F00, isDark)),
            "--vscode-charts-purple" to css(pick(0xB58AF0, 0x7C3AED, isDark)),
            "--vscode-charts-yellow" to css(pick(0xE8B84A, 0xA86A00, isDark)),
            "--vscode-testing-iconPassed" to css(pick(0x62B543, 0x1F8A3B, isDark)),
            "--vscode-terminal-ansiMagenta" to css(pick(0xC77DFF, 0x9B2FCB, isDark)),
            "--vscode-symbolIcon-keywordForeground" to css(pick(0xCF8E6D, 0x0033B3, isDark)),
            "--vscode-symbolIcon-functionForeground" to css(pick(0x56A8F5, 0x00627A, isDark)),
            "--vscode-symbolIcon-classForeground" to css(pick(0xB5B6E3, 0x000000, isDark)),
            "--vscode-symbolIcon-variableForeground" to css(pick(0xC77DFF, 0x871094, isDark)),
            "--vscode-debugTokenExpression-string" to css(pick(0x6AAB73, 0x067D17, isDark)),
            "--vscode-debugTokenExpression-number" to css(pick(0x2AACB8, 0x1750EB, isDark)),
            "--vscode-checkbox-background" to css(input),
            "--vscode-checkbox-border" to css(border),
            "--vscode-toolbar-hoverBackground" to css(hover),
        )

        return JsonObject().apply {
            addProperty("isDark", isDark)
            add("variables", JsonObject().apply {
                variables.forEach { (name, value) -> addProperty(name, value) }
            })
        }
    }
}
