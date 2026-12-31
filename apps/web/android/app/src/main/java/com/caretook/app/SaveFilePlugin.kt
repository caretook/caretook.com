package com.caretook.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Log
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.IOException
import java.util.concurrent.Executors

/**
 * Android's "save as" dialog for a file the app has put in its cache (`keepFile`, lib/native/platform.ts): the person
 * picks the place, and the file is copied there. Only the file's address travels, never its content: Android keeps a
 * call's own words when it puts the app away behind the dialog, and has little room for them.
 */
@CapacitorPlugin(name = "SaveFile")
class SaveFilePlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()

    /** `how`: `saved`, `cancelled`, or `none` where the phone has no such dialog. Rejects when it can't be written. */
    @PluginMethod
    fun save(call: PluginCall) {
        if (cached(call) == null) return call.reject("No such file")
        val ask = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type")?.ifBlank { null } ?: "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name") ?: "file")
        try {
            startActivityForResult(call, ask, "placed")
        } catch (_: ActivityNotFoundException) {
            call.say("none")
        }
    }

    @ActivityCallback
    private fun placed(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val place = result.data?.data
        if (result.resultCode != Activity.RESULT_OK || place == null) return call.say("cancelled")
        worker.execute {
            try {
                val file = cached(call) ?: throw IOException("gone")
                val out = context.contentResolver.openOutputStream(place, "wt") ?: throw IOException("no place")
                out.use { to -> file.inputStream().use { it.copyTo(to) } }
                call.say("saved")
            } catch (e: Exception) {
                Log.w(TAG, "a file wasn't saved: ${e.javaClass.simpleName}")
                // Half a file, or an empty one, would look saved.
                try {
                    DocumentsContract.deleteDocument(context.contentResolver, place)
                } catch (left: Exception) {
                    // Not every place can take one away.
                    Log.w(TAG, "and what was written stays: ${left.javaClass.simpleName}")
                }
                call.reject("The file wasn't saved", e)
            }
        }
    }

    /** The file named, only from the app's own cache. */
    private fun cached(call: PluginCall): File? {
        val path = call.getString("file")?.let { Uri.parse(it).path } ?: return null
        return File(path).canonicalFile.takeIf { it.startsWith(context.cacheDir.canonicalFile) && it.isFile }
    }

    private fun PluginCall.say(how: String) = resolve(JSObject().put("how", how))

    override fun handleOnDestroy() {
        worker.shutdown()
    }

    private companion object {
        const val TAG = "SaveFile"
    }
}
