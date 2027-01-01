package org.samsara.app.page

import android.graphics.Color
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewGroupManager
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.SamsaraSelectManagerDelegate
import com.facebook.react.viewmanagers.SamsaraSelectManagerInterface

@ReactModule(name = SelectViewManager.NAME)
class SelectViewManager : ViewGroupManager<SelectView>(), SamsaraSelectManagerInterface<SelectView> {
  private val delegate = SamsaraSelectManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<SelectView> = delegate
  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) = SelectView(context).also { view ->
    fun send(name: String, fill: WritableMap.() -> Unit) {
      UIManagerHelper.getEventDispatcher(context)
        ?.dispatchEvent(SelectEvent(UIManagerHelper.getSurfaceId(context), view.id, name, fill))
    }
    view.onChoose = { time, chosen, held, done ->
      send("topChoose") {
        putInt("time", time)
        putInt("block", chosen.from.block)
        putInt("from", chosen.from.letter)
        putInt("lastBlock", chosen.to.block)
        putInt("to", chosen.to.letter)
        putBoolean("held", held)
        putBoolean("done", done)
      }
    }
    view.onPlace = { state, top, bottom ->
      send("topPlace") {
        putString("state", state)
        putDouble("top", PixelUtil.toDIPFromPixel(top).toDouble())
        putDouble("bottom", PixelUtil.toDIPFromPixel(bottom).toDouble())
      }
    }
    view.onTurn = { step -> send("topTurn") { putInt("step", step) } }
  }

  @ReactProp(name = "active")
  override fun setActive(view: SelectView, value: Boolean) {
    view.active = value
  }

  @ReactProp(name = "chosen")
  override fun setChosen(view: SelectView, value: String?) = view.choose(value.orEmpty())

  @ReactProp(name = "handle", customType = "Color")
  override fun setHandle(view: SelectView, value: Int?) {
    view.handleColor = value ?: Color.BLACK
  }

  @ReactProp(name = "wash", customType = "Color")
  override fun setWash(view: SelectView, value: Int?) {
    view.washColor = value ?: Color.TRANSPARENT
  }

  @ReactProp(name = "tint", customType = "Color")
  override fun setTint(view: SelectView, value: Int?) {
    view.tintColor = value ?: Color.TRANSPARENT
  }

  @ReactProp(name = "above")
  override fun setAbove(view: SelectView, value: Float) {
    view.coveredAbove = PixelUtil.toPixelFromDIP(value)
  }

  @ReactProp(name = "below")
  override fun setBelow(view: SelectView, value: Float) {
    view.coveredBelow = PixelUtil.toPixelFromDIP(value)
  }

  private class SelectEvent(surface: Int, view: Int, private val name: String, private val fill: WritableMap.() -> Unit) :
    Event<SelectEvent>(surface, view) {
    override fun getEventName() = name
    // None of them may be left out for a later one.
    override fun canCoalesce() = false
    override fun getEventData() = Arguments.createMap().apply(fill)
  }

  companion object {
    const val NAME = "SamsaraSelect"
  }
}
