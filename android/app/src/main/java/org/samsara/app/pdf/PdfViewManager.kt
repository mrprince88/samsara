package org.samsara.app.pdf

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.events.Event
import com.facebook.react.viewmanagers.SamsaraPdfViewManagerDelegate
import com.facebook.react.viewmanagers.SamsaraPdfViewManagerInterface

@ReactModule(name = PdfViewManager.NAME)
class PdfViewManager : SimpleViewManager<PdfView>(), SamsaraPdfViewManagerInterface<PdfView> {
  private val delegate = SamsaraPdfViewManagerDelegate(this)

  private data class Book(val uri: String = "", val scans: String = "", val page: Int = 1)

  /** All the props are needed before opening, and they arrive one at a time. */
  private val pending = HashMap<PdfView, Book>()

  private fun change(view: PdfView, with: Book.() -> Book) {
    pending[view] = (pending[view] ?: Book()).with()
  }

  override fun getDelegate(): ViewManagerDelegate<PdfView> = delegate
  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) = PdfView(context).also { view ->
    view.onPage = { page, pages ->
      view.emit("topPageChange") {
        putInt("page", page)
        putInt("pages", pages)
      }
    }
    view.onFail = { message -> view.emit("topFail") { putString("message", message) } }
  }

  @ReactProp(name = "uri")
  override fun setUri(view: PdfView, value: String?) = change(view) { copy(uri = value.orEmpty()) }

  @ReactProp(name = "scans")
  override fun setScans(view: PdfView, value: String?) = change(view) { copy(scans = value.orEmpty()) }

  @ReactProp(name = "initialPage", defaultInt = 1)
  override fun setInitialPage(view: PdfView, value: Int) = change(view) { copy(page = value) }

  @ReactProp(name = "isDark", defaultBoolean = true)
  override fun setIsDark(view: PdfView, value: Boolean) {
    view.isDark = value
  }

  @ReactProp(name = "look")
  override fun setLook(view: PdfView, value: String?) = view.look(value.orEmpty())

  override fun onAfterUpdateTransaction(view: PdfView) {
    super.onAfterUpdateTransaction(view)
    pending.remove(view)?.let { (uri, scans, page) -> view.open(uri, scans, page) }
  }

  override fun onDropViewInstance(view: PdfView) {
    pending.remove(view)
    view.close()
    super.onDropViewInstance(view)
  }

  private fun PdfView.emit(name: String, fill: WritableMap.() -> Unit) {
    val reactContext = context as ThemedReactContext
    val surface = UIManagerHelper.getSurfaceId(reactContext)
    UIManagerHelper.getEventDispatcher(reactContext)
      ?.dispatchEvent(PdfEvent(surface, id, name, Arguments.createMap().apply(fill)))
  }

  private class PdfEvent(surface: Int, view: Int, private val name: String, private val data: WritableMap) :
    Event<PdfEvent>(surface, view) {
    override fun getEventName() = name
    override fun getEventData() = data
  }

  companion object {
    const val NAME = "SamsaraPdfView"
  }
}
