package org.samsara.app.device

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle

/**
 * What tells a browser to show a page over another app, in a bar of that app's colour. A browser that doesn't know them
 * opens the page the way it always does. They're the same ones that Android's own library for this sends.
 */
private const val SESSION = "android.support.customtabs.extra.SESSION"
private const val BAR_COLOR = "android.support.customtabs.extra.TOOLBAR_COLOR"
private const val SHOW_TITLE = "android.support.customtabs.extra.TITLE_VISIBILITY"
private const val COLOR_SCHEME = "androidx.browser.customtabs.extra.COLOR_SCHEME"
private const val SHARE_STATE = "androidx.browser.customtabs.extra.SHARE_STATE"
private const val LIGHT = 1
private const val DARK = 2
private const val ON = 1

/** Opens a page in the browser chosen on the phone. False if there isn't one. */
fun openInBrowser(context: Context, page: Uri, color: Int, dark: Boolean): Boolean {
  if (page.scheme != "https" && page.scheme != "http") return false
  val intent = Intent(Intent.ACTION_VIEW, page)
    .putExtras(Bundle().apply { putBinder(SESSION, null) })
    .putExtra(BAR_COLOR, color)
    .putExtra(SHOW_TITLE, ON)
    .putExtra(COLOR_SCHEME, if (dark) DARK else LIGHT)
    .putExtra(SHARE_STATE, ON)
    // Without this, a publisher's own app would take the page where someone has it.
    .setPackage(chosenBrowser(context))
  if (context !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  return try {
    context.startActivity(intent)
    true
  } catch (_: ActivityNotFoundException) {
    false
  }
}

/** Null if none has been chosen. Android then asks. */
private fun chosenBrowser(context: Context): String? {
  val anyPage = Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE)
  val found = context.packageManager.resolveActivity(anyPage, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName
  return found?.takeUnless { it == "android" || it == context.packageName }
}
