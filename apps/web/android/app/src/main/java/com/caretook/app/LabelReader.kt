package com.caretook.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Rect
import android.graphics.pdf.PdfRenderer
import android.os.Handler
import android.os.HandlerThread
import android.os.ParcelFileDescriptor
import android.os.ProxyFileDescriptorCallback
import android.os.storage.StorageManager
import android.util.Log
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.MlKit
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.Closeable
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * One printed line and where it is, in the picture's own points: its own width and height round its middle, and how
 * far it leans, in radians, clockwise. The page turns the label level.
 */
class ReadLine(val text: String, val box: Rect, val tilt: Double, val page: Int = 0)

/** A line's place by its corners, clockwise from its top left: the box round a leaning one reaches its neighbors. */
private fun placeOf(line: Text.Line): ReadLine? {
    val at = line.cornerPoints ?: return line.boundingBox?.let { ReadLine(line.text, it, 0.0) }
    val width = hypot((at[1].x - at[0].x).toDouble(), (at[1].y - at[0].y).toDouble())
    val height = hypot((at[3].x - at[0].x).toDouble(), (at[3].y - at[0].y).toDouble())
    val x = at.sumOf { it.x } / 4.0 - width / 2
    val y = at.sumOf { it.y } / 4.0 - height / 2
    val box = Rect(x.roundToInt(), y.roundToInt(), (x + width).roundToInt(), (y + height).roundToInt())
    return ReadLine(line.text, box, atan2((at[1].y - at[0].y).toDouble(), (at[1].x - at[0].x).toDouble()))
}

/** A barcode's digits and its kind, named as the iPhone names it, and where in the picture it is (null: unknown). */
class ReadCode(val value: String, val kind: String, val box: Rect? = null)

/** What a picture says, its lines top to bottom. */
class ReadPage(val lines: List<ReadLine>, val codes: List<ReadCode>)

/** Some of a PDF's pages as one, how many were read, and how many it has. */
class ReadPdf(val page: ReadPage, val pagesRead: Int, val pages: Int)

/**
 * Google's text and barcode readers over a picture, on the phone. Making one starts them, and they then send Google
 * usage numbers (never the picture or its words), so none is made before the person has been told (ReaderNotice.tsx).
 * Everything stays in memory, and nothing is logged. Call from a background thread.
 */
class LabelReader(private val context: Context) : Closeable {
    private val words: TextRecognizer
    private val codes: BarcodeScanner

    init {
        start(context)
        words = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        codes = BarcodeScanning.getClient(
            BarcodeScannerOptions.Builder()
                .setBarcodeFormats(
                    Barcode.FORMAT_UPC_A,
                    Barcode.FORMAT_UPC_E,
                    Barcode.FORMAT_EAN_13,
                    Barcode.FORMAT_EAN_8,
                    Barcode.FORMAT_DATA_MATRIX,
                    Barcode.FORMAT_CODE_128,
                )
                .build(),
        )
    }

    fun read(image: InputImage): ReadPage {
        val said = words.process(image)
        // A picture whose barcodes can't be looked for still gives its words.
        val seen = codes.process(image)
        val lines = Tasks.await(said).textBlocks
            .flatMap { it.lines }
            .mapNotNull(::placeOf)
            .sortedBy { it.box.exactCenterY() }
        val found = runCatching { Tasks.await(seen) }
            // Said, never what was read: without it a box's barcode would fill nothing with no trace.
            .onFailure { Log.w("LabelReader", "barcodes couldn't be looked for: ${it.javaClass.simpleName}") }
            .getOrDefault(emptyList())
            .mapNotNull { code -> code.rawValue?.let { codeOf(it, code.format, code.boundingBox) } }
        return ReadPage(lines, found)
    }

    /** A photo's lines; null when it isn't a picture. */
    fun readPicture(bytes: ByteArray): ReadPage? {
        val picture = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
        try {
            return read(InputImage.fromBitmap(picture, 0))
        } finally {
            picture.recycle()
        }
    }

    /**
     * A PDF's pages `from` until `to` (indexes) as one, each below the last; a line's page counts from `from`. Throws
     * when it isn't one, or a page fails; but pages further on (`from` past 0) end at one that fails, or once `stopped`,
     * with what came before, the first of them always tried. `starts` hears each page's index as it starts.
     */
    fun readPdf(bytes: ByteArray, from: Int, to: Int, starts: (Int) -> Unit, stopped: () -> Boolean): ReadPdf {
        val thread = HandlerThread("pdf").apply { start() }
        try {
            val file = inMemory(bytes, Handler(thread.looper))
            PdfRenderer(file).use { pdf ->
                val lines = mutableListOf<ReadLine>()
                val found = mutableListOf<ReadCode>()
                var top = 0
                var pagesRead = 0
                for (i in from until minOf(pdf.pageCount, to)) {
                    val keeps = from > 0 && pagesRead > 0
                    if (keeps && stopped()) break
                    starts(i)
                    val (read, height) = try {
                        readPage(pdf, i)
                    } catch (error: Throwable) {
                        if (!keeps || (error !is Exception && error !is OutOfMemoryError)) throw error
                        // Said, never what was read: the app sees only fewer pages, as after a stop.
                        Log.w("LabelReader", "page ${i + 1} couldn't be read: ${error.javaClass.simpleName}")
                        break
                    }
                    read.lines.mapTo(lines) {
                        ReadLine(it.text, Rect(it.box).apply { offset(0, top) }, it.tilt, i - from)
                    }
                    found += read.codes
                    top += height
                    pagesRead++
                }
                return ReadPdf(ReadPage(lines, found), pagesRead, pdf.pageCount)
            }
        } finally {
            thread.quitSafely()
        }
    }

    /** One page drawn and read, and how tall it was drawn. */
    private fun readPage(pdf: PdfRenderer, index: Int): Pair<ReadPage, Int> {
        val picture = pdf.openPage(index).use { page -> draw(page) }
        try {
            return read(InputImage.fromBitmap(picture, 0)) to picture.height
        } finally {
            picture.recycle()
        }
    }

    override fun close() {
        words.close()
        codes.close()
    }

    /** A page drawn large enough for small print, on white (a page has no ground of its own). */
    private fun draw(page: PdfRenderer.Page): Bitmap {
        val scale = minOf(PDF_DOTS / PDF_POINTS, MOST_ACROSS / maxOf(page.width, page.height).toFloat())
        val width = maxOf(1, (page.width * scale).toInt())
        val height = maxOf(1, (page.height * scale).toInt())
        val picture = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        picture.eraseColor(Color.WHITE)
        page.render(picture, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
        return picture
    }

    /** The PDF as the file Android's renderer wants, its bytes never leaving memory. */
    private fun inMemory(bytes: ByteArray, handler: Handler): ParcelFileDescriptor =
        context.getSystemService(StorageManager::class.java).openProxyFileDescriptor(
            ParcelFileDescriptor.MODE_READ_ONLY,
            object : ProxyFileDescriptorCallback() {
                override fun onGetSize() = bytes.size.toLong()

                override fun onRead(offset: Long, size: Int, data: ByteArray): Int {
                    val count = minOf(size.toLong(), bytes.size - offset).toInt()
                    if (count <= 0) return 0
                    bytes.copyInto(data, 0, offset.toInt(), offset.toInt() + count)
                    return count
                }

                override fun onRelease() = Unit
            },
            handler,
        )

    companion object {
        private const val PDF_POINTS = 72f
        private const val PDF_DOTS = 220f
        private const val MOST_ACROSS = 3000f
        private var started = false

        /** The app starts Google's readers itself, here: AndroidManifest.xml drops the part that would at every start. */
        @Synchronized
        private fun start(context: Context) {
            if (started) return
            MlKit.initialize(context.applicationContext)
            started = true
        }

        private fun codeOf(value: String, format: Int, box: Rect?): ReadCode = when (format) {
            // As the iPhone says it: the longer kind, a zero before.
            Barcode.FORMAT_UPC_A -> ReadCode("0$value", "ean13", box)
            Barcode.FORMAT_EAN_13 -> ReadCode(value, "ean13", box)
            Barcode.FORMAT_EAN_8 -> ReadCode(value, "ean8", box)
            Barcode.FORMAT_UPC_E -> ReadCode(value, "upce", box)
            Barcode.FORMAT_DATA_MATRIX -> ReadCode(value, "dataMatrix", box)
            Barcode.FORMAT_CODE_128 -> ReadCode(value, "code128", box)
            else -> ReadCode(value, "other", box)
        }
    }
}
