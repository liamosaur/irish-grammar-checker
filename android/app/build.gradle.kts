import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The checker page and the app's strings come from the web project: tools/android-web.mjs builds the
// site in app mode (web/app.ts) and writes its strings (web/strings/) as Android resources.
val webOut = layout.buildDirectory.dir("generated/web")
val webProject = rootDir.parentFile // the web project, one level up
val buildWeb by tasks.registering(Exec::class) {
    description = "Builds the checker page and the app's strings from the web project."
    inputs.files(fileTree(webProject.resolve("web")) { exclude("generated/**") }) // generated: written by this task
    inputs.dir(webProject.resolve("src"))
    inputs.dir(webProject.resolve("data"))
    inputs.file(webProject.resolve("vite.config.ts"))
    inputs.file(webProject.resolve("tools/android-web.mjs"))
    outputs.dir(webOut)
    workingDir = webProject
    commandLine("node", "tools/android-web.mjs", webOut.get().asFile.absolutePath)
}

android {
    namespace = "irish.grammar"
    compileSdk = 36

    defaultConfig {
        applicationId = "irish.grammar"
        // 26: adaptive icons, and a WebView that can be updated to one running the page (module workers, ES2022).
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.0.1"
    }

    // The app's languages; the libraries' other translations are left out.
    androidResources { localeFilters += listOf("en", "ga") }

    sourceSets["main"].assets.srcDir(webOut.map { it.dir("assets") })
    sourceSets["main"].res.srcDir(webOut.map { it.dir("res") })

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

tasks.named("preBuild") { dependsOn(buildWeb) }

dependencies {
    implementation("androidx.activity:activity-ktx:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.webkit:webkit:1.14.0")
}
