using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

/// <summary>
/// Conversación con la página. Ella pide <c>{ action, request, … }</c> y recibe
/// <c>{ request, … }</c>, <c>{ request, error }</c> o <c>{ request, cancelled }</c>.
/// El programa también avisa por su cuenta con <c>{ event, … }</c>.
/// </summary>
internal sealed class Bridge
{
    readonly CoreWebView2 web;
    readonly string home;
    readonly Dictionary<string, Func<Message, Task<object>>> actions = new Dictionary<string, Func<Message, Task<object>>>();

    public Bridge(CoreWebView2 web, string home)
    {
        this.web = web;
        this.home = home;
        web.WebMessageReceived += Receive;
    }

    public void On(string action, Func<Message, Task<object>> handler) { actions[action] = handler; }

    public void Send(string name, object data = null)
    {
        var message = Fields(data);
        message["event"] = name;
        Post(Store.Json.Serialize(message));
    }
    /// <summary>Un aviso cuyo contenido ya es JSON. Evita leerlo y volver a escribirlo.</summary>
    public void SendRaw(string name, string method, string json)
    {
        Post("{\"event\":" + Store.Json.Serialize(name) + ",\"method\":" + Store.Json.Serialize(method) + ",\"params\":" + json + "}");
    }

    async void Receive(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        // Solo la página incluida en el programa puede pedir cosas.
        if (e.Source != home) return;
        Dictionary<string, object> data;
        try { data = Store.Json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); }
        catch (Exception) { return; }
        var message = new Message(data);
        string request = message.Text("request");
        Func<Message, Task<object>> handler;
        if (String.IsNullOrEmpty(request) || !actions.TryGetValue(message.Text("action") ?? "", out handler)) return;
        // Salir del aviso del navegador antes de abrir una ventana de Windows.
        await Task.Yield();
        string reply;
        try
        {
            object result = await handler(message);
            var raw = result as Raw;
            if (raw != null) reply = "{\"request\":" + Store.Json.Serialize(request) + ",\"result\":" + raw.Json + "}";
            else
            {
                var fields = Fields(result);
                fields["request"] = request;
                reply = Store.Json.Serialize(fields);
            }
        }
        catch (OperationCanceledException) { reply = Store.Json.Serialize(new { request, cancelled = true }); }
        catch (Exception ex)
        {
            // Solo el tipo: el mensaje puede llevar el nombre de un archivo.
            Log.Write("acción " + message.Text("action"), ex.GetType().Name + " 0x" + ex.HResult.ToString("X8"));
            reply = Store.Json.Serialize(new { request, error = Explain(ex) });
        }
        Post(reply);
    }

    void Post(string json)
    {
        try { web.PostWebMessageAsJson(json); }
        catch (Exception) { /* La ventana se está cerrando. */ }
    }

    static Dictionary<string, object> Fields(object data)
    {
        var fields = new Dictionary<string, object>();
        if (data != null)
            foreach (var property in data.GetType().GetProperties()) fields[property.Name] = property.GetValue(data, null);
        return fields;
    }

    /// <summary>El fallo contado para quien usa el programa.</summary>
    public static string Explain(Exception ex)
    {
        if (ex is UnauthorizedAccessException) return "Windows no permite usar ese archivo. Comprueba que no sea de solo lectura.";
        if (ex is DirectoryNotFoundException) return "La carpeta ya no está en su sitio.";
        if (ex is FileNotFoundException) return "El archivo ya no está en su sitio.";
        if (ex is System.Text.DecoderFallbackException) return "El archivo no es un texto que NODRA pueda leer.";
        return ex.Message;
    }
}

internal sealed class Message
{
    readonly Dictionary<string, object> data;
    public Message(Dictionary<string, object> data) { this.data = data; }

    public string Text(string name)
    {
        object value;
        return data.TryGetValue(name, out value) ? value as string : null;
    }
    public double Number(string name)
    {
        object value;
        return data.TryGetValue(name, out value) && value is IConvertible && !(value is string)
            ? Convert.ToDouble(value, System.Globalization.CultureInfo.InvariantCulture) : 0;
    }
    public bool Flag(string name)
    {
        object value;
        return data.TryGetValue(name, out value) && value is bool && (bool)value;
    }
    public Message Part(string name)
    {
        object value;
        var part = data.TryGetValue(name, out value) ? value as Dictionary<string, object> : null;
        return part == null ? null : new Message(part);
    }
    public string Json(string name)
    {
        object value;
        return data.TryGetValue(name, out value) && value != null ? Store.Json.Serialize(value) : "{}";
    }
}

/// <summary>Una respuesta que ya viene escrita en JSON.</summary>
internal sealed class Raw
{
    public readonly string Json;
    public Raw(string json) { Json = json; }
}
