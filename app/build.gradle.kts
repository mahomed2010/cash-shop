import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.text.SimpleDateFormat
import java.util.Date

/* v200: ختم البناء — التاريخ والوقت بيتولدوا وقت البناء نفسه، مش مكتوبين بإيد حد.
   نفس الختم بيظهر في الشاشة (عن طريق BuildConfig.BUILD_TS) وبيتسمى بيه ملف الـAPK. */
val buildTs: Long = System.currentTimeMillis()
val buildStamp: String = SimpleDateFormat("yyyy-MM-dd-HHmm").format(Date(buildTs))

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
        versionCode = 224
        versionName = "224"
        buildConfigField("long", "BUILD_TS", "${buildTs}L")
    }

    signingConfigs {
        // مفتاح توقيع واحد مثبّت في الريبو — البصمة لازم تفضل 1E:8B:BE:...:3E:F8 (مسجّلة عند جوجل)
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
        buildConfig = true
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

/* ختم البناء بيتكتب في ملف عشان اسم ملف الـAPK وملف التحديث ياخدوه من نفس المصدر */
rootProject.file("app/build/buildstamp.txt").apply { parentFile.mkdirs(); writeText(buildStamp) }
