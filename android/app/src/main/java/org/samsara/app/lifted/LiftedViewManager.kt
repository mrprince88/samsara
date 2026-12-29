package org.samsara.app.lifted

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.views.view.ReactViewGroup
import com.facebook.react.views.view.ReactViewManager

/**
 * A plain view that's drawn over its neighbours when its elevation is higher than theirs, also halfway through an
 * animation. React Native draws every view with an elevation by itself, which keeps them in the order they were added in.
 */
@ReactModule(name = LiftedViewManager.NAME)
class LiftedViewManager : ReactViewManager() {
  override fun getName() = NAME

  override fun setElevation(view: ReactViewGroup, elevation: Float) {
    view.translationZ = PixelUtil.toPixelFromDIP(elevation)
  }

  companion object {
    const val NAME = "SamsaraLiftedView"
  }
}
