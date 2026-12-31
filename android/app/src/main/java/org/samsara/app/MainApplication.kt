package org.samsara.app

import android.app.Application
import androidx.core.content.res.ResourcesCompat
import com.facebook.cache.disk.DiskCacheConfig
import com.facebook.imagepipeline.backends.okhttp3.OkHttpImagePipelineConfigFactory
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.core.DownsampleMode
import com.facebook.imagepipeline.cache.MemoryCacheParams
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.facebook.imagepipeline.transcoder.SimpleImageTranscoderFactory
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.modules.core.ReactChoreographer
import com.facebook.react.modules.network.OkHttpClientProvider
import com.facebook.react.shell.MainPackageConfig
import java.util.concurrent.TimeUnit
import okhttp3.Dispatcher
import okhttp3.OkHttpClient

class MainApplication : Application(), ReactApplication {
  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList = PackageList(this, MainPackageConfig(pictures()))
        .packages.apply { add(SamsaraPackage()) },
    )
  }

  /**
   * React Native's own settings, but for decoding large pictures at the size they're needed, and with room on disk for the
   * pictures in a week of articles besides the covers.
   */
  private fun pictures(): ImagePipelineConfig =
    OkHttpImagePipelineConfigFactory.newBuilder(this, OkHttpClientProvider.createClient())
      .setDownsampleMode(DownsampleMode.ALWAYS)
      .setBitmapMemoryCacheParamsSupplier {
        MemoryCacheParams(MOST_IN_MEMORY, Int.MAX_VALUE, MOST_IN_MEMORY, Int.MAX_VALUE, Int.MAX_VALUE)
      }
      .setMainDiskCacheConfig(DiskCacheConfig.newBuilder(this).setMaxCacheSize(MOST_ON_DISK).build())
      .setImageTranscoderFactory(SimpleImageTranscoderFactory(MOST_PIXELS_ACROSS))
      .apply { experiment().setBinaryXmlEnabled(true) }
      .build()

  /**
   * Nearly everything comes from one slow server. Five requests at a time, which is usual, would leave a page of covers
   * waiting in line. One that hangs gives up its place to the next.
   */
  private fun client(): OkHttpClient =
    OkHttpClientProvider.createClientBuilder()
      .dispatcher(Dispatcher().apply { maxRequestsPerHost = AT_ONCE })
      .connectTimeout(20, TimeUnit.SECONDS)
      .readTimeout(40, TimeUnit.SECONDS)
      .build()

  override fun onCreate() {
    super.onCreate()
    OkHttpClientProvider.setOkHttpClientFactory(::client)
    ReactChoreographer.initialize(RestingChoreographer(this))
    ReactFontManager.getInstance().apply {
      addCustomFont("Figtree", ResourcesCompat.getFont(this@MainApplication, R.font.figtree))
      addCustomFont("Bricolage", ResourcesCompat.getFont(this@MainApplication, R.font.bricolage))
    }
    loadReactNative(this)
  }

  /** Out of sight, pictures that aren't on the page are only in the way of whatever plays on. They're still on disk. */
  override fun onTrimMemory(level: Int) {
    super.onTrimMemory(level)
    if (level >= TRIM_MEMORY_BACKGROUND && Fresco.hasBeenInitialized()) Fresco.getImagePipeline().clearMemoryCaches()
  }

  private companion object {
    const val MOST_PIXELS_ACROSS = 2048
    /** Some seventy covers of comics, or all of a page of articles. The rest is on disk, a moment away. */
    const val MOST_IN_MEMORY = 32 * 1024 * 1024
    const val MOST_ON_DISK = 120L * 1024 * 1024
    const val AT_ONCE = 12
  }
}
