package org.samsara.app

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager
import org.samsara.app.device.DeviceModule
import org.samsara.app.downloads.DownloadsModule
import org.samsara.app.front.FanViewManager
import org.samsara.app.front.GlideViewManager
import org.samsara.app.page.SelectViewManager
import org.samsara.app.pdf.PdfViewManager
import org.samsara.app.player.PlayerModule
import org.samsara.app.player.SoundViewManager

class SamsaraPackage : BaseReactPackage() {
  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? = when (name) {
    PlayerModule.NAME -> PlayerModule(reactContext)
    DownloadsModule.NAME -> DownloadsModule(reactContext)
    DeviceModule.NAME -> DeviceModule(reactContext)
    else -> null
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(PdfViewManager(), GlideViewManager(), FanViewManager(), SoundViewManager(), SelectViewManager())

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    listOf(PlayerModule.NAME, DownloadsModule.NAME, DeviceModule.NAME).associateWith { name ->
      ReactModuleInfo(name, name, false, false, false, true)
    }
  }
}
