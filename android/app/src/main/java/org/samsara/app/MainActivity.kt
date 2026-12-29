package org.samsara.app

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun getMainComponentName(): String = "Samsara"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
    DefaultReactActivityDelegate(this, mainComponentName)

  /** JavaScript rebuilds the screens itself; restoring their fragments as well would crash. */
  override fun onCreate(savedInstanceState: Bundle?) = super.onCreate(null)
}
