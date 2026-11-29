package dev.braniac.intellij

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import java.nio.file.Files

object BraniacProfile {
    fun read(): JsonElement? = readElement(BraniacPaths.profile)

    fun exists(): Boolean = Files.exists(BraniacPaths.profile)

    fun save(level: String, goals: JsonArray, focus: String?) {
        val profile = JsonObject().apply {
            addProperty("version", 1)
            addProperty("level", level)
            add("goals", goals)
            if (!focus.isNullOrBlank()) {
                addProperty("focus", focus.trim().take(300))
            }
            addProperty("updatedAt", System.currentTimeMillis())
        }
        writeJson(BraniacPaths.profile, profile)
    }
}
