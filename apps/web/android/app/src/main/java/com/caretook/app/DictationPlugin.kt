package com.caretook.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.speech.ModelDownloadListener
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import android.webkit.WebView
import androidx.annotation.RequiresApi
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.WebViewListener
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.IOException
import java.util.Locale
import java.util.concurrent.LinkedBlockingQueue
import kotlin.concurrent.thread
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Listens for the page (lib/native/dictation.ts; the iPhone's is Dictation.swift): the microphone in, the words said
 * out, heard by the phone's own on-phone listener with a list of names as hints. The app opens the microphone itself
 * and hands the sound over in memory: nothing is stored, and nothing is sent. Only the on-phone listener is ever
 * made; the plain one may send sound away. It never logs, and a failure is its kind: a message could hold what was
 * said.
 *
 * One rule above all: with no take in hand, the microphone is off and the phone's listener is gone. Every way out
 * goes through the take's `close()`. Every take has the id the page gave it, which each event carries and a stop or
 * a cancel names, so a late answer or call never touches another take. All of it is the main thread's.
 */
@CapacitorPlugin(
    name = "Dictation",
    permissions = [Permission(alias = "microphone", strings = [Manifest.permission.RECORD_AUDIO])],
)
class DictationPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())

    /** The present take, from its start to the next one's: ended by the phone, it keeps its answer for a late stop. */
    private var present: Take? = null

    /**
     * The app is in front. The phone's own questions over it, for the microphone and for fetching a language, pause it
     * as leaving does, so a take that hasn't opened the microphone outlives a pause; it opens none until it is back.
     */
    private var inFront = true

    /** What holds the page: on the page's own view the browser sets the same switch for itself. */
    private val around get() = bridge.webView.parent as? View

    /** What waits for the app to be in front again; run at once when its take is dropped, to say so. */
    private var whenBack: (() -> Unit)? = null

    /**
     * A page that died or was loaded anew mid-take ran no cancel, and the next one knows of no take. Posted:
     * Capacitor replaces its list of listeners just after the plugins load, and one added here would be lost.
     */
    override fun load() {
        main.post {
            bridge.addWebViewListener(
                object : WebViewListener() {
                    override fun onPageStarted(webView: WebView?) = drop()
                },
            )
        }
    }

    /** Whether this phone can listen in the page's `language` ("en", "es"). */
    @PluginMethod
    fun available(call: PluginCall) = onMain {
        val speech = Speech.of(call.getString("language"))
        if (speech == null || !canListen(context)) return@onMain call.resolve(JSObject().put("able", false))
        speech.ask(context, SUPPORT_MS) { call.resolve(JSObject().put("able", it?.region != null)) }
    }

    /**
     * Answers once the microphone is open, or rejects with the kind: `denied`, `unready`, `failed`, `unsupported`.
     * `take` is the id the page gives this take, `language` what will be spoken. The answer's `spare` is the region
     * listened in where the one wanted isn't on the phone.
     */
    @PluginMethod
    fun start(call: PluginCall) = onMain {
        if (!canListen(context)) return@onMain call.fail("unsupported")
        val id = call.getString("take") ?: return@onMain call.fail("failed")
        val speech = Speech.of(call.getString("language")) ?: return@onMain call.fail("failed")
        val names = call.getArray("names")?.toList<Any>().orEmpty().filterIsInstance<String>()
        drop()
        val take = Take(context, main, id, speech, names) { around?.keepScreenOn = it }
        present = take
        if (getPermissionState("microphone") == PermissionState.GRANTED) return@onMain begin(take, call)
        requestPermissionForAlias("microphone", call, "microphoneAnswered")
    }

    /** The take may have been dropped while the phone's question was up: then the microphone stays shut. */
    @PermissionCallback
    private fun microphoneAnswered(call: PluginCall) = onMain {
        val take = present
        when {
            take == null || take.id != call.getString("take") -> call.fail("failed")
            getPermissionState("microphone") != PermissionState.GRANTED -> {
                drop()
                call.fail("denied")
            }
            else -> begin(take, call)
        }
    }

    private fun begin(take: Take, call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return call.fail("unsupported")
        take.speech.ready(context, READY_MS) { region, spare ->
            if (region == null && present === take) {
                drop()
                return@ready call.fail("unready")
            }
            val go = { listen(take, region, spare, call) }
            if (inFront || present !== take) go() else whenBack = go
        }
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun listen(take: Take, region: String?, spare: Boolean, call: PluginCall) {
        if (present !== take || region == null) return call.fail("failed")
        take.onPreview = { notifyListeners("preview", JSObject().put("take", take.id).put("text", it)) }
        take.onEnded = { notifyListeners("ended", it.said().put("take", take.id)) }
        try {
            take.listen(region)
            call.resolve(JSObject().apply { if (spare) put("spare", region) })
        } catch (_: Exception) {
            drop()
            call.fail("failed")
        }
    }

    /** Ends the take and answers what was said; rejects `failed` with no words, or when `take` isn't the present one. */
    @PluginMethod
    fun stop(call: PluginCall) = onMain {
        val take = present
        if (take == null || take.id != call.getString("take")) return@onMain call.fail("failed")
        take.stop { heard -> if (heard == null) call.fail("failed") else call.resolve(heard.said()) }
    }

    /** Ends a take with no answer; what was said is dropped. Only the present take, named by `take`. */
    @PluginMethod
    fun cancel(call: PluginCall) = onMain {
        if (present?.id == call.getString("take")) drop()
        call.resolve()
    }

    private fun drop() {
        present?.close()
        present = null
        goOn()
    }

    private fun goOn() {
        val waiting = whenBack
        whenBack = null
        waiting?.invoke()
    }

    /** The app is left: a take that listens ends with nothing. One already stopped is written down, its tail cut. */
    private fun left() {
        val take = present ?: return
        if (take.stopped) return take.cutTail()
        val told = take.listening
        drop()
        if (told) notifyListeners("ended", JSObject().put("take", take.id).put("why", "left"))
    }

    override fun handleOnResume() {
        inFront = true
        goOn()
    }

    /**
     * A call over the app is nobody's choice: the take is heard as at its limit. So is one left by hand while a call
     * rings, which looks the same from here.
     */
    override fun handleOnPause() {
        inFront = false
        val take = present?.takeIf { it.listening } ?: return
        if (take.called()) take.end() else left()
    }

    /** Out of sight: a take still starting is over too, and a late answer finds none. */
    override fun handleOnStop() = left()

    override fun handleOnDestroy() = drop()

    private fun onMain(work: () -> Unit) {
        main.post(work)
    }

    private fun Heard?.said(): JSObject =
        if (this == null) JSObject().put("why", "failed") else JSObject().put("text", text).put("floor", floor)

    private fun PluginCall.fail(kind: String) = reject(kind, kind)

    private companion object {
        /** The longest the phone may take to say whether it hears a language. */
        const val SUPPORT_MS = 5_000L

        /** The longest a start waits for the phone's speech files, which may have to be fetched. */
        const val READY_MS = 15_000L
    }
}

/** What a take gave: its words, and how loud the room was under the voice (dBFS). */
private class Heard(val text: String, val floor: Double)

/** Android 13 brought the hints and the sound handed over. */
private fun canListen(context: Context) =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

private fun request(region: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, region)

/**
 * The phone's listeners, one at a time. One made in the moment the last is let go gets that one's end as its own
 * (an error, "disconnected"), so the next waits a little.
 */
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private object Listeners {
    private const val REST_MS = 300L
    private var endedAt = -REST_MS

    /** How long until one may be made. */
    fun rest() = max(0L, endedAt + REST_MS - SystemClock.elapsedRealtime())

    fun make(context: Context): SpeechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)

    fun end(listener: SpeechRecognizer) {
        listener.cancel()
        listener.destroy()
        endedAt = SystemClock.elapsedRealtime()
    }
}

/**
 * One language of the page's as the phone's listener offers it: in the phone's own region where the phone speaks it
 * and the listener offers that, else in the first of `regions`.
 */
private class Speech private constructor(private val language: String, private val regions: List<String>) {
    /**
     * What the listener has: `region` is null where it has none, and `installed` false where it is to fetch. `spare` is
     * one already here, to listen in where that fetch gives nothing.
     */
    class Offer(val region: String?, val installed: Boolean, val spare: String? = null)

    /** The phone's own region is worth a fetch; without it, one already here comes before one to fetch. */
    private fun offer(here: List<String>, toFetch: List<String>): Offer {
        val own = Locale.getDefault().stripExtensions().takeIf { it.language == language }?.toLanguageTag()
        for (wanted in listOf(listOfNotNull(own), regions)) {
            here.firstOf(wanted)?.let { return Offer(it, true) }
            toFetch.firstOf(wanted)?.let { return Offer(it, false, here.firstOf(regions)) }
        }
        return Offer(null, false)
    }

    /** The first of `wanted` that is in the list, as the list writes it. */
    private fun List<String>.firstOf(wanted: List<String>): String? {
        val tags = associateBy { it.replace('_', '-').lowercase(Locale.ROOT) }
        return wanted.firstNotNullOfOrNull { tags[it.replace('_', '-').lowercase(Locale.ROOT)] }
    }

    /** Asks the phone. `done` once, on the main thread, with null when it can't say in time. */
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    fun ask(context: Context, patience: Long, done: (Offer?) -> Unit) =
        once(context, patience, done) { listener, _, answer ->
            support(context, listener) { has ->
                answer(
                    has?.run { offer(installedOnDeviceLanguages, pendingOnDeviceLanguages + supportedOnDeviceLanguages) },
                )
            }
        }

    /** What this listener says it hears; null when it can't say. */
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun support(context: Context, listener: SpeechRecognizer, told: (RecognitionSupport?) -> Unit) =
        listener.checkRecognitionSupport(
            request(regions.first()),
            context.mainExecutor,
            object : RecognitionSupportCallback {
                override fun onSupportResult(has: RecognitionSupport) = told(has)
                override fun onError(error: Int) = told(null)
            },
        )

    /**
     * The region to listen in once its speech files are on the phone. If they aren't, the phone is told to fetch them,
     * and may ask the person first, over the app. Declined, failed or past `patience` (the fetch going on), it is the
     * spare, or null without one. With a spare the phone is told once while the app runs: a no isn't asked again at
     * every take, and a fetch that gets there later is found as installed. `done` also says whether it is the spare.
     */
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    fun ready(context: Context, patience: Long, done: (region: String?, spare: Boolean) -> Unit) {
        val until = SystemClock.elapsedRealtime() + patience
        ask(context, patience) { offer ->
            val region = offer?.region
            when {
                region == null -> done(null, false)
                offer.installed -> done(region, false)
                offer.spare != null && region in toldToFetch -> done(offer.spare, true)
                else -> fetch(context, region, until - SystemClock.elapsedRealtime()) {
                    done(it ?: offer.spare, it == null && offer.spare != null)
                }
            }
        }
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun fetch(context: Context, region: String, patience: Long, done: (String?) -> Unit) =
        once(context, patience, done) { listener, main, answer ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                // Android 13 fetches without a word, and drops the request with its listener if that goes at once: it
                // stays, asked again and again, until the language is here or `patience` is over. It counts as told once
                // the listener has stayed a while.
                listener.triggerModelDownload(request(region))
                val again = object : Runnable {
                    override fun run() {
                        toldToFetch += region
                        main.postDelayed(this, AGAIN_MS)
                        support(context, listener) { has ->
                            has?.installedOnDeviceLanguages?.firstOf(listOf(region))?.let(answer)
                        }
                    }
                }
                main.postDelayed(again, AGAIN_MS)
                return@once
            }
            listener.triggerModelDownload(
                request(region),
                context.mainExecutor,
                object : ModelDownloadListener {
                    override fun onProgress(completedPercent: Int) = Unit
                    override fun onSuccess() = answer(region)
                    override fun onScheduled() = Unit
                    override fun onError(error: Int) = answer(null)
                },
            )
            toldToFetch += region
        }

    /**
     * One question to a listener of its own, which is gone after: the first answer counts, null past `patience`. What
     * `ask` posts on the handler it is given goes with the answer.
     */
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun <T> once(
        context: Context, patience: Long, done: (T?) -> Unit,
        ask: (SpeechRecognizer, Handler, (T?) -> Unit) -> Unit,
    ) {
        val main = Handler(Looper.getMainLooper())
        var listener: SpeechRecognizer? = null
        var open = true
        val answer = { got: T? ->
            if (open) {
                open = false
                main.removeCallbacksAndMessages(null)
                listener?.let(Listeners::end)
                done(got)
            }
        }
        main.postDelayed({ answer(null) }, patience)
        main.postDelayed({
            try {
                ask(Listeners.make(context).also { listener = it }, main, answer)
            } catch (_: Exception) {
                answer(null)
            }
        }, Listeners.rest())
    }

    companion object {
        /** How long between two looks at whether Android 13 has fetched the language. */
        private const val AGAIN_MS = 1_500L

        /** The regions the phone has been told to fetch since the app started. Only the main thread's. */
        private val toldToFetch = mutableSetOf<String>()

        /** The regions tried for each language the page speaks. */
        private val REGIONS = mapOf("en" to listOf("en-US"), "es" to listOf("es-US", "es-MX", "es-ES"))

        /** Null for a language the page has no regions for. */
        fun of(language: String?) = REGIONS[language]?.let { Speech(language.orEmpty(), it) }
    }
}

/**
 * One take: the microphone's sound goes through memory to the phone's listener as it is spoken. Its words so far are
 * the preview, and once the sound ends they are the take's.
 */
private class Take(
    private val context: Context, private val main: Handler, val id: String, val speech: Speech,
    private val names: List<String>,
    /** Keeps the screen on, or lets it go: a phone that locks itself would end the take and lose what was said. */
    private val awake: (Boolean) -> Unit,
) {
    var onPreview: ((String) -> Unit)? = null

    /** The phone ended the take by itself: at its limit, for a call, or as its listener gave up. Null: with no words. */
    var onEnded: ((Heard?) -> Unit)? = null

    /** The microphone is open and nobody has ended the take. */
    var listening = false
        private set

    /** A stop or the limit is ending it, or has: its answer is on its way or here. */
    var stopped = false
        private set

    private var listener: SpeechRecognizer? = null

    /** The listener still to be made (`Listeners.rest`). */
    private var starting: Runnable? = null
    private var closed = false
    private var microphone: Microphone? = null
    private val finished = StringBuilder()
    private var unfinished = ""

    /** The answer, once there is one (a list of one, since it may be null), and who waits for it. */
    private var answer: List<Heard?>? = null
    private var waiting: ((Heard?) -> Unit)? = null

    private val words get() = "$finished $unfinished".trim()

    private val audio = context.getSystemService(AudioManager::class.java)

    /** What the phone's sound was for as the take began: a call under way then is no call that came. */
    private var before = AudioManager.MODE_NORMAL

    /** Ends the wait for a call. */
    private var unwatch: (() -> Unit)? = null

    /** Opens the microphone, and hands its sound to the phone's listener from the first piece. */
    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    fun listen(region: String) {
        val opened = Microphone { main.post { over(heard()) } }
        microphone = opened
        opened.open()
        listening = true
        awake(true)
        main.postDelayed(limit, LIMIT_MS)
        before = audio.mode
        // One answered without leaving the app takes the microphone too. While it only rings, the take goes on.
        val calls = AudioManager.OnModeChangedListener { if (it != AudioManager.MODE_RINGTONE && called()) end() }
        audio.addOnModeChangedListener(context.mainExecutor, calls)
        unwatch = { audio.removeOnModeChangedListener(calls) }
        // What is said before the listener is there waits in memory.
        val hear = Runnable {
            try {
                hear(region, opened)
            } catch (_: Exception) {
                over(null)
            }
        }
        starting = hear
        main.postDelayed(hear, Listeners.rest())
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private fun hear(region: String, opened: Microphone) {
        listener = Listeners.make(context).also {
            it.setRecognitionListener(Words())
            it.startListening(
                request(region)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(names))
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, opened.sound)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, Microphone.RATE)
                    // The sound's end ends the take, never a pause in it.
                    .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE),
            )
        }
    }

    /** A call has come since the take began: it rings, or is under way. */
    fun called() = audio.mode.let { it != AudioManager.MODE_NORMAL && it != before }

    /** The phone ends the take, as after a stop but with no tail. */
    fun end() {
        if (stopped || !listening) return
        main.removeCallbacks(limit)
        finish()
    }

    private val limit = Runnable { end() }

    /** Ends the take after the tail and answers its words, null for none. After the limit, the limit's answer. */
    fun stop(done: (Heard?) -> Unit) {
        answer?.let { return done(it.single()) }
        if (!listening && !stopped) return done(null)
        waiting?.invoke(null)
        waiting = done
        if (stopped) return
        stopped = true
        main.removeCallbacks(limit)
        main.postDelayed(tail, TAIL_MS)
    }

    private val tail = Runnable { finish() }

    /** The microphone still open for a stop's tail closes now. */
    fun cutTail() {
        if (!listening) return
        main.removeCallbacks(tail)
        finish()
    }

    /** The microphone closes, and the listener has a while for the last words. */
    private fun finish() {
        stopped = true
        listening = false
        microphone?.close()
        main.postDelayed(late, PATIENCE_MS)
    }

    private val late = Runnable { over(null) }

    private fun heard() = words.takeIf { it.isNotEmpty() }?.let { Heard(it, microphone?.floor() ?: SILENCE) }

    /** The take has its answer: all is let go, and whoever waits is told, else the page. */
    private fun over(heard: Heard?) {
        if (answer != null || closed) return
        val (waiter, ended) = waiting to onEnded
        // Before the close, which tells a stop still waiting that there are no words.
        answer = listOf(heard)
        stopped = true
        close()
        if (waiter != null) waiter(heard) else ended?.invoke(heard)
    }

    /** Lets everything go at once: the microphone, the sound still held, the phone's listener. A stop still waiting has no words. */
    fun close() {
        closed = true
        listOfNotNull(limit, tail, late, starting).forEach(main::removeCallbacks)
        listening = false
        awake(false)
        unwatch?.invoke()
        unwatch = null
        microphone?.drop()
        microphone = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) listener?.let(Listeners::end)
        listener = null
        onPreview = null
        onEnded = null
        val waiter = waiting
        waiting = null
        if (answer == null && waiter != null) main.post { waiter(null) }
    }

    /** What the listener says. Its error's number is dropped: with words heard the take has them, else it failed. */
    private inner class Words : RecognitionListener {
        private fun Bundle?.text() =
            this?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty().trim()

        private fun keep(said: String) {
            if (said.isNotEmpty()) finished.append(' ').append(said)
            unfinished = ""
            if (words.isNotEmpty()) onPreview?.invoke(words)
        }

        override fun onPartialResults(partialResults: Bundle?) {
            unfinished = partialResults.text()
            if (words.isNotEmpty()) onPreview?.invoke(words)
        }

        override fun onSegmentResults(segmentResults: Bundle) = keep(segmentResults.text())
        override fun onEndOfSegmentedSession() = over(heard())

        /** A listener that knows no segments ends with one answer. */
        override fun onResults(results: Bundle?) {
            keep(results.text())
            over(heard())
        }

        override fun onError(error: Int) = over(heard())
        override fun onReadyForSpeech(params: Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit
    }

    private companion object {
        /** The longest a take runs. */
        const val LIMIT_MS = 60_000L

        /** How long the microphone stays on after Stop, so the last word isn't cut. */
        const val TAIL_MS = 600L

        /** The longest the last words may take after it. */
        const val PATIENCE_MS = 20_000L
        const val SILENCE = -120.0
    }
}

/**
 * The microphone, its sound going into `sound` as it comes. One thread reads it and another hands it on, so a
 * listener that doesn't take its sound never holds the microphone open. `broke`: the microphone gave out.
 */
private class Microphone(private val broke: () -> Unit) {
    private val pieces = LinkedBlockingQueue<ByteArray>()
    private val levels = mutableListOf<Double>()
    private var recorder: AudioRecord? = null
    private val ends = ParcelFileDescriptor.createPipe()

    /** Changed, and the recorder stopped or let go, only under the lock: a recorder let go can't be stopped. */
    @Volatile private var open = false
    private val lock = Any()

    /** Where the listener reads the sound. */
    val sound: ParcelFileDescriptor get() = ends[0]

    /** Only called with the permission granted (`DictationPlugin.start`). */
    @SuppressLint("MissingPermission")
    fun open() {
        val least = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val one = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, max(least, RATE),
        )
        try {
            one.startRecording()
            check(one.recordingState == AudioRecord.RECORDSTATE_RECORDING)
        } catch (error: IllegalStateException) {
            one.release()
            ends[1].close()
            throw error
        }
        recorder = one
        open = true
        thread(isDaemon = true) { read(one) }
        thread(isDaemon = true) { handOn() }
    }

    private fun read(one: AudioRecord) {
        val piece = ByteArray(PIECE)
        while (open) {
            val size = one.read(piece, 0, PIECE)
            if (size <= 0) break
            synchronized(levels) { levels.add(level(piece, size)) }
            pieces.add(piece.copyOf(size))
        }
        val gaveOut = synchronized(lock) {
            one.release()
            recorder = null
            open.also { open = false }
        }
        pieces.add(END)
        if (gaveOut) broke()
    }

    private fun handOn() = try {
        ParcelFileDescriptor.AutoCloseOutputStream(ends[1]).use { out ->
            while (true) {
                val piece = pieces.take()
                if (piece === END) break
                out.write(piece)
            }
        }
    } catch (_: IOException) {
        // The listener is gone: its own end of the take tells the page.
    }

    /** Closes the microphone at once. The sound still held goes on to the listener, and then ends. */
    fun close() = synchronized(lock) {
        if (open) recorder?.stop()
        open = false
    }

    /** Closes it and drops the sound still held. */
    fun drop() {
        close()
        pieces.clear()
        pieces.add(END)
        ends[0].close()
    }

    /** The room's level: what a tenth of the pieces were under, the quiet between the words. */
    fun floor(): Double? = synchronized(levels) { levels.sorted().let { it.getOrNull(it.size / 10) } }

    /** How loud one piece is, in dBFS: 0 is the loudest the microphone can give. */
    private fun level(piece: ByteArray, size: Int): Double {
        var sum = 0.0
        for (at in 0 until size - 1 step 2) {
            val sample = ((piece[at].toInt() and 0xff) or (piece[at + 1].toInt() shl 8)) / 32768.0
            sum += sample * sample
        }
        return 20 * log10(max(sqrt(sum / max(1, size / 2)), 1e-6))
    }

    companion object {
        const val RATE = 16_000

        /** A tenth of a second. */
        private const val PIECE = 3_200
        private val END = ByteArray(0)
    }
}
