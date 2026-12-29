package org.samsara.app

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.view.Choreographer
import com.facebook.react.internal.ChoreographerProvider
import java.util.WeakHashMap

/**
 * React Native asks for a frame on every refresh of the screen, even with nothing to show. From Android 16 on, an app
 * that fell behind once is shown everything a frame late, touches included, until it stops asking for a moment. Left
 * alone, React Native never does. This makes it pause for a few frames when it's behind and nothing is moving.
 */
class RestingChoreographer(app: Application) :
  ChoreographerProvider, ChoreographerProvider.Choreographer, Application.ActivityLifecycleCallbacks {
  private val choreographer by lazy { Choreographer.getInstance() }
  private val watched = WeakHashMap<Activity, Unit>()
  @Volatile private var callback: Choreographer.FrameCallback? = null
  private var refresh = 1_000_000_000L / 60
  private var lastDrawn = 0L
  private var framesBehind = 0
  private var patience = PATIENCE

  init {
    app.registerActivityLifecycleCallbacks(this)
  }

  private val frame = Choreographer.FrameCallback { time ->
    val now = System.nanoTime()
    if (now - time < refresh) {
      framesBehind = 0
      patience = PATIENCE
    } else {
      framesBehind = if (now - lastDrawn > refresh * STILL_FRAMES) framesBehind + 1 else 0
    }
    callback?.doFrame(time)
  }

  override fun getChoreographer(): ChoreographerProvider.Choreographer = this

  override fun postFrameCallback(callback: Choreographer.FrameCallback) {
    this.callback = callback
    if (framesBehind < patience) return choreographer.postFrameCallback(frame)
    framesBehind = 0
    // If it doesn't help, something else is asking for frames. Then try less and less often.
    patience = minOf(patience * 2, MOST_PATIENCE)
    choreographer.postFrameCallbackDelayed(frame, refresh * REST_FRAMES / 1_000_000)
  }

  override fun removeFrameCallback(callback: Choreographer.FrameCallback) = choreographer.removeFrameCallback(frame)

  override fun onActivityStarted(activity: Activity) {
    @Suppress("DEPRECATION")
    val rate = activity.windowManager.defaultDisplay.refreshRate
    if (rate >= 30) refresh = (1_000_000_000 / rate).toLong()
    if (watched.put(activity, Unit) == null) {
      activity.window.decorView.viewTreeObserver.addOnDrawListener { lastDrawn = System.nanoTime() }
    }
  }

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivityPaused(activity: Activity) = Unit
  override fun onActivityStopped(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
  override fun onActivityDestroyed(activity: Activity) = Unit

  private companion object {
    /** How many frames in a row have to be late before it's more than a hiccup. */
    const val PATIENCE = 6
    const val MOST_PATIENCE = 240
    /** Nothing has moved for this many frames. */
    const val STILL_FRAMES = 6
    /** Long enough for Android to see that the app has caught up. */
    const val REST_FRAMES = 4
  }
}
