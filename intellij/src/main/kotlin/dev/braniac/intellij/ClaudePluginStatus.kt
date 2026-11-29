package dev.braniac.intellij

import com.google.gson.JsonObject
import com.intellij.openapi.project.Project
import com.intellij.openapi.roots.ProjectRootManager
import java.nio.file.Path
import java.nio.file.Paths

object ClaudePluginStatus {
    private const val PLUGIN_NAME = "braniac"

    fun read(project: Project): String {
        val folders = folders(project)
        val home = System.getenv("HOME")?.takeIf { it.isNotBlank() } ?: System.getProperty("user.home")
        val configDir = System.getenv("CLAUDE_CONFIG_DIR")?.takeIf { it.isNotBlank() }
            ?: Paths.get(home, ".claude").toString()
        val installed = readJson(Paths.get(configDir, "plugins", "installed_plugins.json"))
        val keys = installed?.obj("plugins")?.entrySet()
            ?.filter { (key, value) ->
                isOurs(key) && value.isJsonArray && value.asJsonArray.any { record ->
                    appliesHere(record as? JsonObject, folders)
                }
            }
            ?.map { it.key }
            ?: return "missing"
        if (keys.isEmpty()) {
            return "missing"
        }

        val files = mutableListOf<Path>()
        files.add(Paths.get(configDir, "settings.json"))
        for (folder in folders) {
            files.add(folder.resolve(".claude").resolve("settings.json"))
            files.add(folder.resolve(".claude").resolve("settings.local.json"))
        }
        val layers = files.map { readJson(it) }

        val isEnabled = keys.any { key ->
            var value: Boolean? = null
            for (layer in layers) {
                val next = layer?.obj("enabledPlugins")?.get(key)
                if (next != null && next.isJsonPrimitive && next.asJsonPrimitive.isBoolean) {
                    value = next.asBoolean
                }
            }
            value != false
        }
        return if (isEnabled) "enabled" else "disabled"
    }

    private fun folders(project: Project): List<Path> {
        val roots = ProjectRootManager.getInstance(project).contentRoots.map { Paths.get(it.path) }
        if (roots.isNotEmpty()) {
            return roots
        }
        return listOfNotNull(project.basePath?.let { Paths.get(it) })
    }

    private fun isOurs(key: String): Boolean = key.substringBefore('@') == PLUGIN_NAME

    private fun appliesHere(record: JsonObject?, folders: List<Path>): Boolean {
        if (record == null) {
            return false
        }
        val scope = record.str("scope")
        if (scope == null || scope == "user") {
            return true
        }
        val projectPath = record.str("projectPath") ?: return false
        val resolved = try {
            Paths.get(projectPath).toAbsolutePath().normalize()
        } catch (_: Throwable) {
            return false
        }
        return folders.any { folder ->
            try {
                folder.toAbsolutePath().normalize() == resolved
            } catch (_: Throwable) {
                false
            }
        }
    }
}
