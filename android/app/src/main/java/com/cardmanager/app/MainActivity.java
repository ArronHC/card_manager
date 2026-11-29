package com.cardmanager.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 注册自定义原生插件（动态防截屏、生物识别、SAF 加密备份文件读写）。
        // FLAG_SECURE 由用户偏好在前端启动时动态同步（自用默认关闭）。
        registerPlugin(CardManagerNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
