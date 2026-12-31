package org.samsara.app.device;

import android.text.Layout;
import android.view.View;
import android.widget.TextView;
import androidx.annotation.Nullable;
import com.facebook.react.views.text.PreparedLayout;
import com.facebook.react.views.text.PreparedLayoutTextView;

/** How a text on the screen is laid out. In Java, as Kotlin isn't let near the view React Native draws its texts with. */
final class Letters {
  final Layout layout;
  /** How far down the view its first line begins. */
  final float top;

  private Letters(Layout layout, float top) {
    this.layout = layout;
    this.top = top;
  }

  @Nullable
  static Letters of(View view) {
    if (view instanceof PreparedLayoutTextView) {
      PreparedLayout prepared = ((PreparedLayoutTextView) view).getPreparedLayout();
      if (prepared == null) return null;
      return new Letters(prepared.getLayout(), view.getPaddingTop() + prepared.getVerticalOffset());
    }
    if (view instanceof TextView) {
      Layout layout = ((TextView) view).getLayout();
      return layout == null ? null : new Letters(layout, ((TextView) view).getTotalPaddingTop());
    }
    return null;
  }
}
