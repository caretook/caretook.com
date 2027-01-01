package com.caretook.app

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.os.Build
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import kotlin.math.roundToInt

/**
 * A picked photo the page can't decode, decoded by the phone (lib/native/photoFile.ts): Android's web view reads no
 * HEIC, Android itself does from 9. It comes back upright, as a JPEG with none of the photo's own data (its place,
 * say). Nothing here logs.
 */
@CapacitorPlugin(name = "PhotoFile")
class PhotoFilePlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun toJpeg(call: PluginCall) {
        val photo = call.getString("photo")
        val most = call.getInt("maxSide") ?: 0
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || photo == null || most <= 0) {
            call.resolve(JSObject().put("failed", "unsupported"))
            return
        }
        worker.execute {
            val answer = JSObject()
            try {
                val source = ImageDecoder.createSource(ByteBuffer.wrap(Base64.decode(photo, Base64.URL_SAFE)))
                val picture = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    val (width, height) = info.size.width to info.size.height
                    val scale = most.toDouble() / maxOf(width, height)
                    if (scale < 1) {
                        decoder.setTargetSize(
                            (width * scale).roundToInt().coerceAtLeast(1),
                            (height * scale).roundToInt().coerceAtLeast(1),
                        )
                    }
                }
                val out = ByteArrayOutputStream()
                val written = picture.compress(Bitmap.CompressFormat.JPEG, QUALITY, out)
                picture.recycle()
                if (written) answer.put("jpeg", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                else answer.put("failed", "unreadable")
            } catch (_: Exception) {
                answer.put("failed", "unreadable")
            } catch (_: OutOfMemoryError) {
                answer.put("failed", "unreadable")
            }
            call.resolve(answer)
        }
    }

    override fun handleOnDestroy() {
        worker.shutdown()
    }

    private companion object {
        /** High: the page encodes it once more, as it does every photo. */
        const val QUALITY = 95
    }
}
