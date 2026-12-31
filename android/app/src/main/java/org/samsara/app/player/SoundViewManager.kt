package org.samsara.app.player

import android.graphics.Color
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.SamsaraSoundManagerDelegate
import com.facebook.react.viewmanagers.SamsaraSoundManagerInterface

@ReactModule(name = SoundViewManager.NAME)
class SoundViewManager : SimpleViewManager<SoundView>(), SamsaraSoundManagerInterface<SoundView> {
  private val delegate = SamsaraSoundManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<SoundView> = delegate
  override fun getName() = NAME
  override fun createViewInstance(context: ThemedReactContext) = SoundView(context)

  @ReactProp(name = "tint", customType = "Color")
  override fun setTint(view: SoundView, value: Int?) {
    view.color = value ?: Color.WHITE
  }

  companion object {
    const val NAME = "SamsaraSound"
  }
}
