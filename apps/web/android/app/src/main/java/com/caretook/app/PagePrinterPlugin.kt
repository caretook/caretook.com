package com.caretook.app

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Prints the page shown (lib/native/print.ts) with the phone's own print dialog, which also saves it as a PDF: a web
 * view has no `window.print`. The iPhone's is PagePrinter.swift.
 */
@CapacitorPlugin(name = "PagePrinter")
class PagePrinterPlugin : Plugin() {
    /** The page's call, until the dialog is up. The main thread's. */
    private var opening: PluginCall? = null
    private val main = Handler(Looper.getMainLooper())

    /** Answers once the dialog is up; rejects when it can't open. */
    @PluginMethod
    fun print(call: PluginCall) = activity.runOnUiThread {
        val printer = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
        if (printer == null || opening != null) return@runOnUiThread call.reject("The print dialog can't open")
        val title = call.getString("title")?.ifBlank { null } ?: "Caretook"
        try {
            val pages = bridge.webView.createPrintDocumentAdapter(title)
            printer.print(title, pages, PrintAttributes.Builder().build())
            opening = call
            // The dialog pauses the app as it comes up. One that somehow doesn't still lets the page go on.
            main.postDelayed({ if (opening === call) answer() }, MOST_WAIT_MS)
        } catch (e: Exception) {
            call.reject("The print dialog didn't open", e)
        }
    }

    override fun handleOnPause() {
        super.handleOnPause()
        answer()
    }

    private fun answer() {
        opening?.resolve()
        opening = null
    }

    private companion object {
        const val MOST_WAIT_MS = 5_000L
    }
}
