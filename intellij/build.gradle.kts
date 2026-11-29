import org.jetbrains.intellij.platform.gradle.IntelliJPlatformType

plugins {
    id("java")
    id("org.jetbrains.kotlin.jvm") version "2.1.0"
    id("org.jetbrains.intellij.platform") version "2.9.0"
}

group = "dev.braniac"
version = "0.1.0"

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

dependencies {
    intellijPlatform {
        create(IntelliJPlatformType.IntellijIdea, "2025.3.1")
        bundledPlugin("com.intellij.modules.jcef")
    }
}

kotlin {
    jvmToolchain(17)
}

val repoRoot = rootDir.parentFile
val webOutput = layout.buildDirectory.dir("web")

val buildWeb by tasks.registering(Exec::class) {
    group = "build"
    description = "Builds the shared Guide renderer and Mermaid assets with esbuild."
    workingDir = repoRoot
    commandLine("npm", "run", "intellij:web")
    environment("BRANIAC_INTELLIJ_WEB", webOutput.get().asFile.absolutePath)
    inputs.dir(repoRoot.resolve("shared"))
    inputs.file(repoRoot.resolve("scripts/build-intellij.mjs"))
    inputs.file(repoRoot.resolve("package.json"))
    outputs.dir(webOutput)
}

tasks.processResources {
    from(buildWeb) {
        into("web")
    }
}

intellijPlatform {
    buildSearchableOptions = false
    pluginConfiguration {
        id = "dev.braniac.intellij"
        name = "Braniac"
        version = project.version.toString()
        ideaVersion {
            sinceBuild = "253"
        }
    }
}
