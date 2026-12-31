package org.samsara.app.device

import android.graphics.Bitmap
import android.net.http.SslError
import android.os.Build
import android.os.Message
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.ClientCertRequest
import android.webkit.HttpAuthHandler
import android.webkit.RenderProcessGoneDetail
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.annotation.RequiresApi
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.uimanager.UIManagerHelper
import java.io.ByteArrayInputStream

/** How often a view that isn't there yet is looked for, once every frame or so. */
private const val TRIES = 30
private const val FRAME = 16L

/**
 * Has a page's web view leave these hosts alone, and download no files and no pictures. The page asks for it before its views are on the screen, so they may
 * have to be waited for. Says false if there's no web view, or it can't be done on this phone.
 */
fun keepQuiet(context: ReactApplicationContext, tag: Int, hosts: Set<String>, tries: Int = TRIES, done: (Boolean) -> Unit) {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return done(false)
  val view = runCatching { UIManagerHelper.getUIManagerForReactTag(context, tag)?.resolveView(tag) }.getOrNull()
  val web = view?.let(::webViewIn)
  if (web == null) {
    if (tries == 0) return done(false)
    UiThreadUtil.runOnUiThread({ keepQuiet(context, tag, hosts, tries - 1, done) }, FRAME)
    return
  }
  web.setDownloadListener(null)
  // Nobody sees its pictures. The text says where they are, and those that are read are fetched for the reader.
  web.settings.blockNetworkImage = true
  val client = web.webViewClient
  if (client is QuietClient) client.hosts = hosts else web.webViewClient = QuietClient(client, hosts)
  done(true)
}

private fun webViewIn(view: View): WebView? = when (view) {
  is WebView -> view
  is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { webViewIn(view.getChildAt(it)) }
  else -> null
}

/** Answers for some hosts with nothing, and leaves everything else to the client that was there. */
@RequiresApi(Build.VERSION_CODES.O)
private class QuietClient(private val rest: WebViewClient, @Volatile var hosts: Set<String>) : WebViewClient() {
  /** "ads.example.com" is quiet if "example.com" is. The page itself always loads. */
  private fun isQuiet(request: WebResourceRequest): Boolean {
    if (request.isForMainFrame || hosts.isEmpty()) return false
    var host = request.url.host?.lowercase() ?: return false
    while (true) {
      if (host in hosts) return true
      host = host.substringAfter('.', "").ifEmpty { return false }
    }
  }

  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
    if (isQuiet(request)) WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
    else rest.shouldInterceptRequest(view, request)

  @Deprecated("Deprecated in Java")
  @Suppress("DEPRECATION")
  override fun shouldOverrideUrlLoading(view: WebView, url: String) = rest.shouldOverrideUrlLoading(view, url)

  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
    rest.shouldOverrideUrlLoading(view, request)

  override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) = rest.onPageStarted(view, url, favicon)

  override fun onPageFinished(view: WebView, url: String?) = rest.onPageFinished(view, url)

  override fun onLoadResource(view: WebView, url: String?) = rest.onLoadResource(view, url)

  override fun onPageCommitVisible(view: WebView, url: String?) = rest.onPageCommitVisible(view, url)

  @Deprecated("Deprecated in Java")
  @Suppress("DEPRECATION")
  override fun onReceivedError(view: WebView, code: Int, description: String?, url: String?) =
    rest.onReceivedError(view, code, description, url)

  // The old form of this is told about the page itself only, and the client that was there knows no other.
  override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) =
    rest.onReceivedError(view, request, error)

  override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) =
    rest.onReceivedHttpError(view, request, response)

  override fun onFormResubmission(view: WebView, dontResend: Message?, resend: Message?) =
    rest.onFormResubmission(view, dontResend, resend)

  override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) =
    rest.doUpdateVisitedHistory(view, url, isReload)

  override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) =
    rest.onReceivedSslError(view, handler, error)

  override fun onReceivedClientCertRequest(view: WebView, request: ClientCertRequest) =
    rest.onReceivedClientCertRequest(view, request)

  override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String?, realm: String?) =
    rest.onReceivedHttpAuthRequest(view, handler, host, realm)

  override fun shouldOverrideKeyEvent(view: WebView, event: KeyEvent) = rest.shouldOverrideKeyEvent(view, event)

  override fun onUnhandledKeyEvent(view: WebView, event: KeyEvent) = rest.onUnhandledKeyEvent(view, event)

  override fun onScaleChanged(view: WebView, before: Float, now: Float) = rest.onScaleChanged(view, before, now)

  override fun onReceivedLoginRequest(view: WebView, realm: String?, account: String?, args: String?) =
    rest.onReceivedLoginRequest(view, realm, account, args)

  override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail) =
    rest.onRenderProcessGone(view, detail)

  @RequiresApi(Build.VERSION_CODES.O_MR1)
  override fun onSafeBrowsingHit(view: WebView, request: WebResourceRequest, threat: Int, callback: SafeBrowsingResponse) =
    rest.onSafeBrowsingHit(view, request, threat, callback)
}
