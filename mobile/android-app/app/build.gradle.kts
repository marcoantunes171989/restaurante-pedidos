plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "br.com.pedidoprime.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.com.pedidoprime.hml"
        minSdk = 28
        targetSdk = 35
        versionCode = 1
        versionName = "0.1-prova"
        // Fase 0: só homologação. O app não sai deste endereço.
        buildConfigField("String", "HOST", "\"homologacao.pedidoprime.com.br\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
}
