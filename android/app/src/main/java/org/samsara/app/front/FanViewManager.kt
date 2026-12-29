package org.samsara.app.front

import android.graphics.Color
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.SamsaraFanManagerDelegate
import com.facebook.react.viewmanagers.SamsaraFanManagerInterface

@ReactModule(name = FanViewManager.NAME)
class FanViewManager : ViewGroupManager<FanView>(), SamsaraFanManagerInterface<FanView> {
  private val delegate = SamsaraFanManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<FanView> = delegate
  override fun getName() = NAME
  override fun createViewInstance(context: ThemedReactContext) = FanView(context)

  @ReactProp(name = "turn")
  override fun setTurn(view: FanView, value: Float) {
    view.turn = value
  }

  @ReactProp(name = "near")
  override fun setNear(view: FanView, value: Float) {
    view.near = PixelUtil.toPixelFromDIP(value)
  }

  @ReactProp(name = "far")
  override fun setFar(view: FanView, value: Float) {
    view.far = PixelUtil.toPixelFromDIP(value)
  }

  @ReactProp(name = "round")
  override fun setRound(view: FanView, value: Float) {
    view.round = PixelUtil.toPixelFromDIP(value)
  }

  @ReactProp(name = "shade", customType = "Color")
  override fun setShade(view: FanView, value: Int?) {
    view.shade = value ?: Color.BLACK
  }

  @ReactProp(name = "shadow", customType = "Color")
  override fun setShadow(view: FanView, value: Int?) {
    view.shadow = value ?: Color.TRANSPARENT
  }

  override fun onAfterUpdateTransaction(view: FanView) {
    super.onAfterUpdateTransaction(view)
    view.invalidate()
  }

  companion object {
    const val NAME = "SamsaraFan"
  }
}
