package com.caretook.app

import android.Manifest
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.RectF
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.Base64
import android.util.Log
import android.util.Size
import android.view.HapticFeedbackConstants
import android.view.ViewGroup
import android.view.WindowManager
import androidx.annotation.OptIn
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import com.google.mlkit.vision.common.InputImage
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/**
 * Reads printed text with the phone (lib/native/textCapture.ts; the iPhone's is TextCapture.swift): the live camera
 * behind the page, a photo, a PDF. Google's readers start with the first of these, never before (LabelReader). An
 * answer can be a label's text, so nothing here logs, and a failure is its kind.
 */
@CapacitorPlugin(
    name = "TextCapture",
    permissions = [Permission(alias = "camera", strings = [Manifest.permission.CAMERA])],
)
class TextCapturePlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private var reader: LabelReader? = null

    /** How often a reading of further pages was told to stop: each compares it with what it was as it was asked for. */
    private val pdfStops = AtomicInteger()

    // The main thread's: a scan's camera, and the number that a start still on its way checks it is still wanted by.
    private var turn = 0

    /** The turn the phone's camera question was asked in. */
    private var asking = 0

    /** Frames in a row the reader threw on, counted on the worker. */
    @Volatile private var misses = 0
    private var camera: ProcessCameraProvider? = null
    private var preview: PreviewView? = null
    private var window = RectF()

    /** The running camera's photo, where it can take one beside what it shows and reads (`bind`). */
    private var still: ImageCapture? = null
    private var held = false
    private var shooting = false

    /** When the camera last gave a frame, or was bound to give them. */
    @Volatile private var frameAt = 0L

    /** Rises each time the camera is bound (`attach`). */
    @Volatile private var bindings = 0

    /** The newest `watch`: an older one is over. */
    private var watches = 0

    // The light, the main thread's too. The bound camera, its gauge and its light last as long as it is bound.
    private var bound: Camera? = null
    private var gauge = LightGauge()
    private var lit = false

    /** The light is wanted: it comes back with the next camera of the same scan (`bind`), until it is tapped off. */
    private var wantsLight = false

    /** Nobody chose the light: it is wanted only where `settle` finds it dark. */
    private var onlyIfDark = false

    /** The light was wanted as the scan came to rest, which put it out: "Keep scanning" brings it back. */
    private var wantedAtRest = false

    /** The newest `settle`: an older one still waiting is over. */
    private var settles = 0

    /** Who waits for the light that is coming on: one ask of the camera for them all, since a second cancels the first. */
    private var shining: MutableList<(Boolean) -> Unit>? = null

    /** The turn that goes on once its light is back (`resume`): what is read until then was read in the dark. */
    private var darkTurn = NO_TURN

    /** How the last scan was weighed, in a debug build alone (`lastLook`). */
    private var looked = JSObject()

    /** The last frame read had words. */
    private var worded = false

    /** Rises as a light is settled: a frame begun before that was seen by another light, and isn't told. */
    @Volatile private var lights = 0

    @PluginMethod
    fun available(call: PluginCall) {
        val has = context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)
        call.resolve(JSObject().put("camera", has).put("model", false).put("light", hasLight()))
    }

    @PluginMethod
    fun start(call: PluginCall) {
        if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return call.fail("unsupported")
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            open(call)
        } else {
            activity.runOnUiThread {
                asking = turn
                requestPermissionForAlias("camera", call, "cameraAnswered")
            }
        }
    }

    /** The scan may have been closed while the phone's question was up: then the camera stays shut. */
    @PermissionCallback
    private fun cameraAnswered(call: PluginCall) = activity.runOnUiThread {
        when {
            asking != turn -> call.fail("stopped")
            getPermissionState("camera") == PermissionState.GRANTED -> open(call)
            else -> call.fail("cameraDenied")
        }
    }

    private fun open(call: PluginCall) = activity.runOnUiThread {
        close()
        val mine = turn
        window = windowOf(call)
        val coming = ProcessCameraProvider.getInstance(context)
        coming.addListener({
            if (mine != turn) return@addListener call.fail("stopped")
            try {
                show(coming.get())
                call.resolve(JSObject().put("ok", true))
            } catch (_: Exception) {
                close()
                call.fail("failed")
            }
        }, ContextCompat.getMainExecutor(context))
    }

    private fun show(provider: ProcessCameraProvider) {
        val page = bridge.webView
        val parent = page.parent as ViewGroup
        val view = PreviewView(context).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
        parent.addView(view, 0, ViewGroup.MarginLayoutParams(1, 1))
        camera = provider
        preview = view
        place()
        page.setBackgroundColor(Color.TRANSPARENT)
        // The app switcher's picture of a label, and a dark screen while a bottle turns.
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Bound once it has a size: what it shows and what is read are then the same part of the picture.
        val mine = turn
        view.post {
            if (mine != turn) return@post
            try {
                bind(provider, view)
            } catch (_: Exception) {
                ended("failed")
            }
        }
    }

    /**
     * The picture, the reading and the photo, where the camera can give all three with the reading as fine as without
     * the photo. Else (many cheaper phones) the first two, and a photo takes the reading's place for its moment.
     * `again`: in place of a camera that went silent (`watch`).
     */
    private fun bind(provider: ProcessCameraProvider, view: PreviewView, again: Boolean = false) {
        still = null
        val alone = attach(provider, view, reads = true, null)
        val photo = newPhoto()
        val beside = try {
            attach(provider, view, reads = true, photo)
        } catch (_: IllegalArgumentException) {
            0
        }
        if (beside > 0 && beside >= alone) still = photo else attach(provider, view, reads = true, null)
        // A camera bound anew has its light out: the same light again, and the page starts nothing over for it.
        if (wantsLight) shine { if (it) notifyListeners("light", JSObject().put("on", true)) }
        watch(provider, view, again)
    }

    /**
     * A camera can be bound and give no picture, with no error. One silent while it should read is bound afresh, once:
     * frames must come before the next time. Still silent, the page is told, and has the way to start it again.
     */
    private fun watch(provider: ProcessCameraProvider, view: PreviewView, again: Boolean) {
        val mine = ++watches
        val began = SystemClock.uptimeMillis()
        frameAt = began
        val over = { mine != watches || camera !== provider || preview !== view || held }
        fun silent(): Boolean {
            val limit = if (frameAt == began) FIRST_SILENCE_MS else SILENCE_MS
            return !shooting && SystemClock.uptimeMillis() - frameAt >= limit
        }
        fun look() {
            if (over()) return
            // A photo may have the camera for itself: the silence counts from its end.
            if (shooting && frameAt != began) frameAt = SystemClock.uptimeMillis()
            if (!silent()) {
                view.postDelayed(::look, WATCH_MS)
                return
            }
            // A long reading keeps the next frame waiting: only once the worker is free is it a silence.
            worker.execute {
                activity.runOnUiThread {
                    when {
                        over() -> Unit
                        !silent() -> look()
                        again && frameAt == began -> {
                            Log.w(TAG, "the camera gives no picture")
                            ended("failed")
                        }
                        else -> {
                            Log.w(TAG, "the camera went silent: bound again")
                            try {
                                bind(provider, view, again = true)
                            } catch (_: Exception) {
                                ended("failed")
                            }
                        }
                    }
                }
            }
        }
        look()
    }

    private fun newPhoto() = ImageCapture.Builder()
        .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
        .setFlashMode(ImageCapture.FLASH_MODE_OFF)
        .build()

    /** Starts the camera for these, in place of what it ran for. Answers how many pixels are read. */
    private fun attach(provider: ProcessCameraProvider, view: PreviewView, reads: Boolean, photo: ImageCapture?): Int {
        val measure = LightGauge()
        val shown = measure.on(Preview.Builder()).build().apply { surfaceProvider = view.surfaceProvider }
        val size = ResolutionSelector.Builder()
            .setResolutionStrategy(
                ResolutionStrategy(Size(1920, 1440), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
            )
            .build()
        val read = ImageAnalysis.Builder()
            .setResolutionSelector(size)
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
        val mine = turn
        val binding = ++bindings
        // A frame still being read as the camera is bound again says nothing of the new camera.
        val came = { if (binding == bindings) frameAt = SystemClock.uptimeMillis() }
        read.setAnalyzer(worker) { frame ->
            came()
            frame.use { look(it, mine) }
            // The next frame comes a moment after a long reading: the silence counts from its end.
            came()
        }
        val group = UseCaseGroup.Builder().addUseCase(shown)
        if (reads) group.addUseCase(read)
        photo?.let { group.addUseCase(it) }
        view.viewPort?.let { group.setViewPort(it) }
        val which = if (provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) {
            CameraSelector.DEFAULT_BACK_CAMERA
        } else {
            CameraSelector.DEFAULT_FRONT_CAMERA
        }
        letGo(provider)
        bound = provider.bindToLifecycle(activity, which, group.build())
        gauge = measure
        return read.resolutionInfo?.resolution?.let { it.width * it.height } ?: 0
    }

    private fun letGo(provider: ProcessCameraProvider?) {
        bound = null
        lit = false
        shining = null
        worded = false
        provider?.unbindAll()
    }

    /** One moment's picture, read and told, on the worker. */
    @OptIn(ExperimentalGetImage::class)
    private fun look(frame: ImageProxy, mine: Int) {
        val image = frame.image ?: return
        val light = lights
        val turned = frame.imageInfo.rotationDegrees
        val page = try {
            theReader().read(InputImage.fromMediaImage(image, turned)).also { misses = 0 }
        } catch (e: Exception) {
            // One frame may fail; a reader that fails every time must not leave the screen looking for ever.
            if (++misses == MOST_MISSES) {
                Log.w(TAG, "the reader failed on $MOST_MISSES frames in a row: ${e.javaClass.simpleName}")
                activity.runOnUiThread { if (mine == turn) ended("failed") }
            }
            return
        }
        val seen = upright(frame.cropRect, frame.width, frame.height, turned)
        activity.runOnUiThread {
            if (mine != turn || light != lights || seen.isEmpty) return@runOnUiThread
            // The part of the picture shown fills the window.
            val across = window.width() / seen.width()
            val down = window.height() / seen.height()
            val lines = page.lines.filter { seen.contains(it.box.centerX(), it.box.centerY()) }.map {
                it to RectF(
                    window.left + (it.box.left - seen.left) * across,
                    window.top + (it.box.top - seen.top) * down,
                    window.left + (it.box.right - seen.left) * across,
                    window.top + (it.box.bottom - seen.top) * down,
                )
            }
            worded = lines.isNotEmpty()
            if (mine == darkTurn) return@runOnUiThread
            // A barcode in the part of the picture not shown is another package's, as a line there is: left out, and
            // so is one whose place the reader didn't give.
            val codes = page.codes.filter { it.box?.let { box -> seen.contains(box.centerX(), box.centerY()) } == true }
            notifyListeners("text", said(lines, codes))
        }
    }

    /** The shown part of a frame, turned as its text is. */
    private fun upright(crop: Rect, width: Int, height: Int, turned: Int): Rect = when (turned) {
        90 -> Rect(height - crop.bottom, crop.left, height - crop.top, crop.right)
        180 -> Rect(width - crop.right, height - crop.bottom, width - crop.left, height - crop.top)
        270 -> Rect(crop.top, width - crop.right, crop.bottom, width - crop.left)
        else -> crop
    }

    @PluginMethod
    fun place(call: PluginCall) = activity.runOnUiThread {
        window = windowOf(call)
        place()
        call.resolve()
    }

    /** The camera where the page shows it: the page's points are the screen's, less its density. */
    private fun place() {
        val view = preview ?: return
        val page = bridge.webView
        val dots = context.resources.displayMetrics.density
        view.layoutParams = (view.layoutParams as ViewGroup.MarginLayoutParams).apply {
            width = maxOf(1, (window.width() * dots).toInt())
            height = maxOf(1, (window.height() * dots).toInt())
            leftMargin = page.left + (window.left * dots).toInt()
            topMargin = page.top + (window.top * dots).toInt()
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) = activity.runOnUiThread {
        close()
        call.resolve()
    }

    /** Ends a scan, one still starting too. */
    private fun close() {
        turn++
        misses = 0
        lightOut()
        wantedAtRest = false
        letGo(camera)
        camera = null
        still = null
        held = false
        shooting = false
        val view = preview ?: return
        preview = null
        (view.parent as? ViewGroup)?.removeView(view)
        bridge.webView.setBackgroundColor(Color.WHITE)
        activity.window.clearFlags(
            WindowManager.LayoutParams.FLAG_SECURE or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
        )
    }

    private fun ended(why: String) {
        close()
        notifyListeners("ended", JSObject().put("why", why))
    }

    /** The app was left. The camera's own permission question pauses it too, but before a camera is shown. */
    override fun handleOnPause() {
        super.handleOnPause()
        if (preview != null) ended("left")
    }

    override fun handleOnDestroy() {
        close()
        worker.execute {
            reader?.close()
            reader = null
        }
        worker.shutdown()
        super.handleOnDestroy()
    }

    /** The light beside the running scan, on or off. "light" tells the page when it went on or out by itself. */
    @PluginMethod
    fun light(call: PluginCall) = activity.runOnUiThread {
        val told = { on: Boolean -> call.resolve(JSObject().put("on", on)) }
        if (call.getBoolean("on") != true) {
            lightOut()
            return@runOnUiThread told(false)
        }
        // A tap wins over what was or would be weighed. While a photo has the camera it is kept (`bind`).
        onlyIfDark = false
        wantsLight = true
        shine(told)
    }

    /**
     * Settles the light before a scan begins, and answers once it is, with the light or without: at the first word, or
     * 1.5 seconds on. `darkBelow`: nobody chose it, so it comes on only where it is darker than that. One on already
     * stays on.
     */
    @PluginMethod
    fun settle(call: PluginCall) = activity.runOnUiThread {
        looked = JSObject()
        val mine = ++settles
        val scan = turn
        val below = call.getFloat("darkBelow")
        if (call.getBoolean("light") != true || !hasLight()) {
            lightOut()
        } else if (!wantsLight) {
            onlyIfDark = below != null
            wantsLight = below == null
        }
        val over = { mine != settles || scan != turn || !(wantsLight || onlyIfDark) }
        fun weigh() {
            // The camera may still be starting, or be a photo's for a moment.
            until(6_000, { over() || lit || (bound != null && !shooting) }) {
                val by = gauge
                until(if (lit) 0 else 1_500, { over() || worded }) {
                    until(if (onlyIfDark) 500 else 0, { over() || by.settled }) {
                        // Said to be dark, it is looked at for half a second more: one look that says otherwise is
                        // enough. A camera that can't say gets the light: a dark scan with none reads nothing.
                        val bright = { onlyIfDark && below != null && (by.brightness ?: below - 1) >= below }
                        until(if (onlyIfDark) 500 else 0, { over() || bright() }) {
                            // A photo had the camera meanwhile: the scan's own is weighed anew.
                            if (!over() && onlyIfDark && (shooting || gauge !== by)) return@until weigh()
                            if (!over() && onlyIfDark) {
                                wantsLight = !bright()
                                onlyIfDark = false
                                keepWeighed(by.brightness)
                                if (!wantsLight) notifyListeners("light", JSObject().put("on", false))
                            }
                            if (!over() && !lit) shine { if (it) notifyListeners("light", JSObject().put("on", true)) }
                            seenByLight(over) { call.resolve(JSObject().put("on", lit)) }
                        }
                    }
                }
            }
        }
        weigh()
    }

    /** How dark the last scan was found, for the setting to say in a try: a debug build alone, in memory, sent nowhere. */
    @PluginMethod
    fun lastLook(call: PluginCall) = activity.runOnUiThread { call.resolve(looked) }

    private fun keepWeighed(seen: Float?) {
        if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
        looked = JSObject().put("on", wantsLight)
        seen?.let { looked.put("seen", it.toDouble()) }
    }

    /** Goes on once the light that is wanted is on and the camera has exposed for it. At once where none is. */
    private fun seenByLight(over: () -> Boolean, then: () -> Unit) {
        until(if (over()) 0 else 2_000, { over() || lit }) {
            until(if (lit) 200 else 0, { over() }) {
                until(if (lit) 400 else 0, { over() || gauge.settled }) {
                    lights++
                    then()
                }
            }
        }
    }

    /** Goes on at the first look that finds it so, or once the time is up. */
    private fun until(limit: Long, so: () -> Boolean, then: () -> Unit) {
        val last = SystemClock.uptimeMillis() + limit
        fun look() {
            if (so() || SystemClock.uptimeMillis() >= last) then() else bridge.webView.postDelayed(::look, 50)
        }
        look()
    }

    /** Asked of the back camera itself: a phone may say it has a light that this camera doesn't. */
    private fun hasLight(): Boolean = try {
        val cameras = context.getSystemService(CameraManager::class.java)
        val about = cameras.cameraIdList.map { cameras.getCameraCharacteristics(it) }
        about.firstOrNull { it.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK }
            ?.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
    } catch (e: Exception) {
        false.also { Log.w(TAG, "the camera didn't say whether it has a light: ${e.javaClass.simpleName}") }
    }

    /** The bound camera's light, on. False when it has none, or it was put out or let go meanwhile. */
    private fun shine(then: (Boolean) -> Unit) {
        val on = bound
        if (on == null || shooting) return then(false)
        if (!on.cameraInfo.hasFlashUnit()) {
            lightOut()
            return then(false)
        }
        shining?.let {
            it.add(then)
            return
        }
        val waiting = mutableListOf(then)
        shining = waiting
        val coming = on.cameraControl.enableTorch(true)
        coming.addListener({
            // Put out, or its camera let go, meanwhile.
            if (shining !== waiting) return@addListener waiting.forEach { it(false) }
            shining = null
            try {
                coming.get()
                lit = true
            } catch (e: Exception) {
                Log.w(TAG, "the light didn't come on: ${e.javaClass.simpleName}")
                lightOut()
            }
            waiting.forEach { it(lit) }
        }, ContextCompat.getMainExecutor(context))
    }

    /** The light out for good: tapped off, not to be had, or the scan is over. */
    private fun lightOut() {
        val was = wantsLight || lit
        wantsLight = false
        onlyIfDark = false
        lit = false
        shining = null
        if (!was) return
        bound?.cameraControl?.enableTorch(false)
        notifyListeners("light", JSObject().put("on", false))
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val app = Uri.fromParts("package", context.packageName, null)
        activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app))
        call.resolve()
    }

    /**
     * One short buzz, for a person whose eyes are on the bottle; for a `kind` of "light", a single light tap. It needs
     * no permission, and heeds the phone's setting.
     */
    @PluginMethod
    fun buzz(call: PluginCall) = activity.runOnUiThread {
        val kind = when {
            call.getString("kind") == "light" -> HapticFeedbackConstants.CONTEXT_CLICK
            // The buzz of "done" where the phone has one: a hand turning a bottle misses a lighter one.
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> HapticFeedbackConstants.CONFIRM
            else -> HapticFeedbackConstants.LONG_PRESS
        }
        bridge.webView.performHapticFeedback(kind)
        call.resolve()
    }

    /** The scan said to stop: nothing more is read, and the camera is let go. That the picture stays is not proven on a phone. */
    @PluginMethod
    fun hold(call: PluginCall) = activity.runOnUiThread {
        // A frame still on the worker belongs to no turn now.
        turn++
        wantedAtRest = wantsLight
        lightOut()
        letGo(camera)
        held = camera != null
        call.resolve()
    }

    /**
     * On with a scan that was held. `light`: it is the same scan that goes on, so a light the rest put out comes back,
     * and it answers once the camera sees by it.
     */
    @PluginMethod
    fun resume(call: PluginCall) = activity.runOnUiThread {
        val provider = camera
        val view = preview
        held = false
        wantsLight = call.getBoolean("light") == true && wantedAtRest
        wantedAtRest = false
        if (provider != null && view != null) {
            try {
                bind(provider, view)
            } catch (_: Exception) {
                ended("failed")
            }
        }
        val scan = turn
        if (wantsLight) darkTurn = scan
        seenByLight({ scan != turn || !wantsLight }) {
            if (darkTurn == scan) darkTurn = NO_TURN
            call.resolve()
        }
    }

    /**
     * One photo of what the live view shows, as a JPEG (base64) with its size as it stands upright: the page's drawing
     * over the view aims it. In memory only. `most`: it is as fine as this camera takes one, so the phone's own
     * camera would give nothing sharper. `failed`: `none` when no scan runs or this camera takes none, else `failed`.
     */
    @PluginMethod
    fun photo(call: PluginCall) = activity.runOnUiThread {
        val provider = camera ?: return@runOnUiThread call.fail("none")
        val view = preview ?: return@runOnUiThread call.fail("none")
        if (shooting) return@runOnUiThread call.fail("failed")
        // A held scan let its camera go, and some cameras can't take one while they read: it runs for the photo alone.
        val photo = still.takeUnless { held } ?: newPhoto().also {
            try {
                attach(provider, view, reads = false, it)
            } catch (_: Exception) {
                goOn(provider, view)
                return@runOnUiThread call.fail("none")
            }
        }
        // On the camera a photo has for itself, the light the scan had. Beside the reading it is on already.
        if (wantsLight && !lit) shine { }
        view.display?.let { photo.targetRotation = it.rotation }
        shooting = true
        // Once: the camera's answer, or the limit where it never gives one.
        var out = false
        // `lost`: the camera still owes it, and would keep the next one waiting behind it.
        val over = { lost: Boolean ->
            out = true
            shooting = false
            if (lost || still !== photo) goOn(provider, view)
        }
        view.postDelayed({
            if (!out) {
                Log.w(TAG, "no photo came in $STILL_LIMIT_MS ms")
                over(true)
                call.fail("failed")
            }
        }, STILL_LIMIT_MS)
        val taken = object : ImageCapture.OnImageCapturedCallback() {
            override fun onCaptureSuccess(image: ImageProxy) {
                val answer = try {
                    image.use { shot(it) }
                } catch (e: Exception) {
                    null.also { Log.w(TAG, "the photo wasn't cut: ${e.javaClass.simpleName}") }
                } catch (_: OutOfMemoryError) {
                    null.also { Log.w(TAG, "the photo wasn't cut: out of memory") }
                }
                tell { if (answer == null) call.fail("failed") else call.resolve(answer) }
            }

            override fun onError(exception: ImageCaptureException) {
                Log.w(TAG, "the camera took no photo: ${exception.imageCaptureError}")
                tell { call.fail("failed") }
            }

            private fun tell(answer: () -> Unit) = activity.runOnUiThread {
                if (out) return@runOnUiThread
                over(false)
                answer()
            }
        }
        // A camera of its own has exposed for the light first; beside the reading it has already.
        if (still === photo || !wantsLight) {
            photo.takePicture(worker, taken)
        } else {
            seenByLight({ out || preview !== view || !wantsLight }) {
                when {
                    out -> Unit
                    preview === view -> photo.takePicture(worker, taken)
                    // The scan is over, and `shooting` may be the next one's by now.
                    else -> {
                        out = true
                        call.fail("failed")
                    }
                }
            }
        }
    }

    /** The scan as it was before a photo had its camera, unless it was stopped meanwhile. */
    private fun goOn(provider: ProcessCameraProvider, view: PreviewView) {
        if (camera !== provider || preview !== view) return
        if (held) return letGo(provider)
        try {
            bind(provider, view)
        } catch (_: Exception) {
            ended("failed")
        }
    }

    /** The shown part of a photo, upright. */
    private fun shot(image: ImageProxy): JSObject? {
        val room = image.planes[0].buffer
        val bytes = ByteArray(room.remaining()).also { room.get(it) }
        @Suppress("DEPRECATION")
        val whole = BitmapRegionDecoder.newInstance(bytes, 0, bytes.size, false) ?: return uncut("not opened")
        val shown = try {
            whole.decodeRegion(image.cropRect, BitmapFactory.Options())
        } finally {
            whole.recycle()
        } ?: return uncut("no part of it read")
        val turn = Matrix().apply { postRotate(image.imageInfo.rotationDegrees.toFloat()) }
        val upright = Bitmap.createBitmap(shown, 0, 0, shown.width, shown.height, turn, true)
        if (upright !== shown) shown.recycle()
        val out = ByteArrayOutputStream()
        val written = upright.compress(Bitmap.CompressFormat.JPEG, STILL_QUALITY, out)
        val answer = JSObject().put("width", upright.width).put("height", upright.height).put("most", true)
        upright.recycle()
        if (!written) return uncut("not written")
        return answer.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
    }

    private fun uncut(why: String): JSObject? = null.also { Log.w(TAG, "the photo wasn't cut: $why") }

    @PluginMethod
    fun readPicture(call: PluginCall) = readStill(call) { bytes ->
        theReader().readPicture(bytes)?.let { page -> said(page.lines.map { it to RectF(it.box) }, page.codes) }
    }

    /**
     * Every page is drawn and read here (`drawn`), so the pages the app names as pictures are too. `from` and `to`
     * (indexes, `to` left out) ask for other pages than the first: lines then count from `from`, and `stopPdf` ends the
     * reading after the page in hand. "page" says each page's own number, from 1, as it starts.
     */
    @PluginMethod
    fun readPdf(call: PluginCall) {
        val from = maxOf(call.getInt("from") ?: 0, 0)
        val to = call.getInt("to") ?: MOST_PAGES
        val stops = pdfStops.get()
        readStill(call) { bytes ->
            val read = theReader().readPdf(
                bytes,
                from,
                to,
                starts = { notifyListeners("page", JSObject().put("page", it + 1)) },
                stopped = { pdfStops.get() != stops },
            )
            said(read.page.lines.map { it to RectF(it.box) }, read.page.codes)
                .put("pages", read.pages)
                .put("pagesRead", read.pagesRead)
                .put("drawn", true)
        }
    }

    /** Ends the reading of a PDF's further pages after the page in hand, which `readPdf` then answers with. */
    @PluginMethod
    fun stopPdf(call: PluginCall) {
        pdfStops.incrementAndGet()
        call.resolve()
    }

    private fun readStill(call: PluginCall, read: (ByteArray) -> JSObject?) {
        val data = call.getString("data") ?: return call.fail("unreadable")
        worker.execute {
            val answer = try {
                read(Base64.decode(data, Base64.DEFAULT))
            } catch (_: Exception) {
                null
            } catch (_: OutOfMemoryError) {
                null
            }
            if (answer == null) call.fail("unreadable") else call.resolve(answer)
        }
    }

    /** Android's own model needs a package this app doesn't have. */
    @PluginMethod
    fun sortText(call: PluginCall) = call.fail("unavailable")

    /** The worker's, made at the first reading. */
    private fun theReader() = reader ?: LabelReader(context).also { reader = it }

    private fun said(lines: List<Pair<ReadLine, RectF>>, codes: List<ReadCode>): JSObject {
        val told = JSArray()
        for ((line, at) in lines) {
            val box = JSObject()
                .put("x", at.left.toDouble()).put("y", at.top.toDouble())
                .put("width", at.width().toDouble()).put("height", at.height().toDouble())
            told.put(JSObject().put("text", line.text).put("box", box).put("tilt", line.tilt).put("page", line.page))
        }
        val found = JSArray()
        for (code in codes) found.put(JSObject().put("value", code.value).put("kind", code.kind))
        return JSObject().put("lines", told).put("barcodes", found)
    }

    private fun windowOf(call: PluginCall): RectF {
        val at = call.getObject("window") ?: JSObject()
        val x = at.optDouble("x", 0.0).toFloat()
        val y = at.optDouble("y", 0.0).toFloat()
        return RectF(x, y, x + at.optDouble("width", 0.0).toFloat(), y + at.optDouble("height", 0.0).toFloat())
    }

    private fun PluginCall.fail(kind: String) = resolve(JSObject().put("failed", kind))

    private companion object {
        /** A label or a printout is short. */
        const val MOST_PAGES = 20

        /** About a second of frames: the reader isn't coming back. */
        const val MOST_MISSES = 10

        /** How long a camera may give no frame: just bound, and once it has given one. Looked at this often. */
        const val FIRST_SILENCE_MS = 8_000L
        const val SILENCE_MS = 4_000L
        const val WATCH_MS = 500L

        /** Sooner than the page gives up (`STILL_LIMIT_MS`, textCapture.ts), so its next tap is taken. */
        const val STILL_LIMIT_MS = 12_000L

        /** As the iPhone's. */
        const val STILL_QUALITY = 90
        const val TAG = "TextCapture"

        /** No scan's turn: they count up from 0. */
        const val NO_TURN = -1
    }
}
