package org.samsara.app.front

import com.facebook.react.bridge.Arguments
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.SamsaraGlideManagerDelegate
import com.facebook.react.viewmanagers.SamsaraGlideManagerInterface

@ReactModule(name = GlideViewManager.NAME)
class GlideViewManager : ViewGroupManager<GlideView>(), SamsaraGlideManagerInterface<GlideView> {
  private val delegate = SamsaraGlideManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<GlideView> = delegate
  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) = GlideView(context).also { view ->
    view.onGlide = { x ->
      UIManagerHelper.getEventDispatcher(context)
        ?.dispatchEvent(GlideEvent(UIManagerHelper.getSurfaceId(context), view.id, PixelUtil.toDIPFromPixel(x)))
    }
  }

  @ReactProp(name = "step")
  override fun setStep(view: GlideView, value: Float) {
    view.step = PixelUtil.toPixelFromDIP(value)
  }

  @ReactProp(name = "first")
  override fun setFirst(view: GlideView, value: Int) {
    if (!view.isAttachedToWindow) view.first = value
  }

  @ReactProp(name = "single")
  override fun setSingle(view: GlideView, value: Boolean) {
    view.single = value
  }

  private class GlideEvent(surface: Int, view: Int, private val x: Float) : Event<GlideEvent>(surface, view) {
    override fun getEventName() = "topGlide"
    override fun getEventData() = Arguments.createMap().apply { putDouble("x", x.toDouble()) }
  }

  companion object {
    const val NAME = "SamsaraGlide"
  }
}
