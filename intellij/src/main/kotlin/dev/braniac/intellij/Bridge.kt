package dev.braniac.intellij

import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonNull
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption

val gson: Gson = GsonBuilder().create()

fun readElement(path: Path): JsonElement? {
    return try {
        val text = Files.readString(path, StandardCharsets.UTF_8)
        JsonParser.parseString(text)
    } catch (_: Throwable) {
        null
    }
}

fun readJson(path: Path): JsonObject? = readElement(path) as? JsonObject

fun writeJson(path: Path, value: JsonElement) {
    Files.createDirectories(path.parent)
    val temp = path.resolveSibling("${path.fileName}.${ProcessHandle.current().pid()}.tmp")
    Files.writeString(temp, gson.toJson(value), StandardCharsets.UTF_8)
    try {
        Files.move(temp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    } catch (_: Throwable) {
        Files.move(temp, path, StandardCopyOption.REPLACE_EXISTING)
    }
}

fun isSafeId(value: String?): Boolean {
    return value != null && value.matches(Regex("^[A-Za-z0-9_-]{1,128}$"))
}

fun JsonObject.str(name: String): String? {
    val value = get(name) ?: return null
    if (!value.isJsonPrimitive || !value.asJsonPrimitive.isString) {
        return null
    }
    return value.asString
}

fun JsonObject.num(name: String): Long? {
    val value = get(name) ?: return null
    return if (value.isJsonPrimitive && value.asJsonPrimitive.isNumber) value.asLong else null
}

fun JsonObject.int(name: String): Int? = num(name)?.toInt()

fun JsonObject.bool(name: String): Boolean? {
    val value = get(name) ?: return null
    return if (value.isJsonPrimitive && value.asJsonPrimitive.isBoolean) value.asBoolean else null
}

fun JsonObject.obj(name: String): JsonObject? = get(name) as? JsonObject

fun JsonObject.arr(name: String): JsonArray? = get(name) as? JsonArray

fun JsonArray.objects(): List<JsonObject> = mapNotNull { it as? JsonObject }

fun JsonArray.at(index: Int): JsonElement? = if (index in 0 until size()) get(index) else null

fun JsonObject.copyObject(): JsonObject = gson.toJsonTree(this).asJsonObject

fun JsonElement.copyElement(): JsonElement = gson.toJsonTree(this)

fun jsonOrNull(value: JsonElement?): JsonElement = value ?: JsonNull.INSTANCE
