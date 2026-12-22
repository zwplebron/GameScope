plugins {
 id("com.android.application") version "9.0.0"
 id("com.google.devtools.ksp") version "2.3.4"
}
android {
 namespace="cn.gamescope.pad"
 buildFeatures { buildConfig=true }
 compileSdk=36
 defaultConfig { buildConfigField("String","SERVER","\""+(System.getenv("GAMESCOPE_ORIGIN") ?: "")+"\"");  applicationId="cn.gamescope.pad"; minSdk=30; targetSdk=35; versionCode=1; versionName="0.1" }
 compileOptions { sourceCompatibility=JavaVersion.VERSION_17; targetCompatibility=JavaVersion.VERSION_17 }
}
dependencies {
 implementation("androidx.work:work-runtime-ktx:2.10.2")
 implementation("androidx.room:room-runtime:2.7.2")
 ksp("androidx.room:room-compiler:2.7.2")
}
