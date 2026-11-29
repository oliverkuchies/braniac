package dev.braniac.intellij

import com.intellij.openapi.application.PathManager
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths
import java.nio.file.StandardCopyOption

object WebAssets {
    val directory: Path by lazy { extract() }

    private fun extract(): Path {
        val target = Paths.get(PathManager.getSystemPath(), "braniac", "web")
        Files.createDirectories(target)
        for (name in listOf("guide.html", "guide.js", "mermaid.min.js")) {
            val resource = WebAssets::class.java.getResourceAsStream("/web/$name")
                ?: throw IllegalStateException(
                    "Braniac web asset $name is missing. Run `npm run intellij:web` before building the plugin.",
                )
            resource.use { input ->
                Files.copy(input, target.resolve(name), StandardCopyOption.REPLACE_EXISTING)
            }
        }
        return target
    }

    fun baseUrl(): String {
        val url = directory.toUri().toString()
        return if (url.endsWith("/")) url else "$url/"
    }

    fun guideHtml(): String {
        val nonce = java.util.UUID.randomUUID().toString().replace("-", "")
        val mermaid = directory.resolve("mermaid.min.js").toUri().toString()
        return Files.readString(directory.resolve("guide.html"))
            .replace("__BRANIAC_NONCE__", nonce)
            .replace("__BRANIAC_MERMAID__", mermaid)
    }
}
