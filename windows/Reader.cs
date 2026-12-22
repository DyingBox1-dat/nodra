using System;
using System.Linq;
using System.Threading.Tasks;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

/// <summary>Lee los textos de una imagen con el reconocimiento incluido en Windows, sin conexión.</summary>
internal static class Reader
{
    /// <summary>El tamaño de letra de una pantalla queda por debajo de lo que el lector prefiere.</summary>
    const double Enlarge = 2;
    /// <summary>Límite de la imagen ampliada, en píxeles: cada uno ocupa cuatro bytes de memoria.</summary>
    const double Largest = 40e6;

    static OcrEngine Engine()
    {
        // El lector español también lee inglés; el inglés pierde las tildes y la eñe.
        var spanish = OcrEngine.AvailableRecognizerLanguages.FirstOrDefault(l => l.LanguageTag.StartsWith("es"));
        return spanish != null ? OcrEngine.TryCreateFromLanguage(spanish) : OcrEngine.TryCreateFromUserProfileLanguages();
    }

    // El await de C# para estas operaciones necesita el SDK de Windows al compilar; esto no.
    static Task<T> Finish<T>(IAsyncOperation<T> operation)
    {
        var done = new TaskCompletionSource<T>();
        operation.Completed = (result, status) =>
        {
            if (status == AsyncStatus.Completed) done.SetResult(result.GetResults());
            else if (status == AsyncStatus.Error) done.SetException(result.ErrorCode);
            else done.SetCanceled();
        };
        return done.Task;
    }

    public static async Task<object> Read(Message message)
    {
        string url = message.Text("image") ?? "";
        byte[] image = Convert.FromBase64String(url.Substring(url.IndexOf(',') + 1));
        var engine = Engine();
        if (engine == null) throw new NotSupportedException("Este Windows no tiene instalado el lector de textos.");
        using (var stream = new InMemoryRandomAccessStream())
        {
            using (var writer = new DataWriter(stream))
            {
                writer.WriteBytes(image);
                await Finish(writer.StoreAsync());
                writer.DetachStream();
            }
            stream.Seek(0);
            var decoder = await Finish(BitmapDecoder.CreateAsync(stream));
            double wide = decoder.PixelWidth, high = decoder.PixelHeight;
            double scale = Math.Min(Enlarge, Math.Min(OcrEngine.MaxImageDimension / Math.Max(wide, high), Math.Sqrt(Largest / (wide * high))));
            var size = new BitmapTransform
            {
                ScaledWidth = (uint)Math.Max(1, wide * scale),
                ScaledHeight = (uint)Math.Max(1, high * scale),
                InterpolationMode = BitmapInterpolationMode.Cubic
            };
            using (var bitmap = await Finish(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied,
                size, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage)))
            {
                var result = await Finish(engine.RecognizeAsync(bitmap));
                return new
                {
                    lines = result.Lines.Select(line => new
                    {
                        text = line.Text,
                        words = line.Words.Select(word => new
                        {
                            text = word.Text,
                            x = Math.Round(word.BoundingRect.X / scale, 1),
                            y = Math.Round(word.BoundingRect.Y / scale, 1),
                            width = Math.Round(word.BoundingRect.Width / scale, 1),
                            height = Math.Round(word.BoundingRect.Height / scale, 1)
                        })
                    })
                };
            }
        }
    }
}
