import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.mohamed.arafa.cashshop"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.mohamed.arafa.cashshop"
        minSdk = 23
        targetSdk = 34
        versionCode = 118
        versionName = "118"
    }

    signingConfigs {
        // v118: مفتاح توقيع واحد مثبّت في الريبو — البصمة لازم تفضل 1E:8B:BE:...:3E:F8
        // (مسجّلة عند جوجل للـOAuth). لو المفتاح اتغير، التطبيق مش هيقدر يتحدّث فوق القديم.
        getByName("debug") {
            storeFile = rootProject.file("tools/signing/debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("debug")
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core)
    implementation(libs.androidx.webkit)
}
