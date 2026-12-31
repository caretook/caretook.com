package com.caretook.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TextCapturePlugin.class);
        registerPlugin(PhotoFilePlugin.class);
        registerPlugin(PagePrinterPlugin.class);
        registerPlugin(SaveFilePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        ReminderChannel.make(this);
    }
}
