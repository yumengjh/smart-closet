package com.smartcloset.yuda;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 状态栏与导航条后面的底色。Android 15 起系统强制内容铺满全屏，setStatusBarColor 不再生效；
 * Capacitor 会给窗口让出这两条的位置，露出来的就是窗口背景，这里让它跟随应用的深浅主题。
 */
@CapacitorPlugin(name = "YudaShell")
public class ShellPlugin extends Plugin {

    @PluginMethod
    public void setBackground(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("color 需要是 #rrggbb");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
