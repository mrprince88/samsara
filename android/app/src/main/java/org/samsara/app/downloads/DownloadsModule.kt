package org.samsara.app.downloads

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import org.samsara.app.specs.NativeDownloadsSpec
import org.json.JSONArray
import org.json.JSONObject

class DownloadsModule(private val context: ReactApplicationContext) : NativeDownloadsSpec(context) {
  private val center = DownloadCenter.get(context)
  private val onDownload: (Download) -> Unit = { emitOnChange(it.toJson().toString()) }
  private var picking: Promise? = null

  private val onPicked: ActivityEventListener = object : BaseActivityEventListener() {
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
      if (requestCode != PICK_FOLDER) return
      data?.data?.takeIf { resultCode == Activity.RESULT_OK }?.let { uri ->
        context.contentResolver.takePersistableUriPermission(uri, READ_WRITE)
        center.folder = uri
      }
      picking?.resolve(if (resultCode == Activity.RESULT_OK) center.folderName() else "")
      picking = null
    }
  }

  override fun initialize() {
    super.initialize()
    context.addActivityEventListener(onPicked)
    center.listeners += onDownload
    center.restart()
  }

  override fun invalidate() {
    center.listeners -= onDownload
    context.removeActivityEventListener(onPicked)
    super.invalidate()
  }

  override fun list(): String = JSONArray(center.all().map { it.toJson() }).toString()
  override fun enqueue(requestJson: String) = center.enqueue(JSONObject(requestJson))
  override fun pause(id: String) = center.pause(id)
  override fun resume(id: String) = center.resume(id)
  override fun remove(id: String) = center.remove(id)
  override fun folderName(): String = center.folderName()

  override fun pickFolder(promise: Promise) {
    val activity = context.currentActivity ?: return promise.resolve("")
    picking?.resolve("")
    picking = promise
    try {
      activity.startActivityForResult(
        Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(READ_WRITE or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),
        PICK_FOLDER,
      )
    } catch (error: ActivityNotFoundException) {
      picking = null
      promise.reject("no_picker", "This device has no folder picker.", error)
    }
  }

  companion object {
    const val NAME = NativeDownloadsSpec.NAME
    private const val PICK_FOLDER = 7301
    private const val READ_WRITE = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
  }
}
