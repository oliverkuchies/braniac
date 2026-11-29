package dev.braniac.intellij

import java.nio.file.Path
import java.nio.file.Paths

object BraniacPaths {
    private val home: Path = Paths.get(
        System.getenv("HOME")?.takeIf { it.isNotBlank() } ?: System.getProperty("user.home"),
        ".braniac",
    )

    val sessions: Path get() = home.resolve("sessions")
    val windows: Path get() = home.resolve("windows")
    val profile: Path get() = home.resolve("profile.json")

    fun sessionFile(sessionId: String, name: String): Path = sessions.resolve(sessionId).resolve(name)

    fun historyFile(sessionId: String, name: String): Path = sessions.resolve(sessionId).resolve("history").resolve(name)
}
