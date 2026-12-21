using System.Text.Json;
using System.Text.Json.Serialization;

namespace TaskFlow.Api;

internal sealed class TaskEnumConverter<TEnum> : JsonConverter<TEnum> where TEnum : struct, Enum
{
    private static readonly Dictionary<TEnum, string> Names = Enum.GetValues<TEnum>()
        .ToDictionary(value => value, value => JsonNamingPolicy.CamelCase.ConvertName(value.ToString()));

    private static readonly Dictionary<string, TEnum> Values = Names
        .ToDictionary(pair => pair.Value, pair => pair.Key, StringComparer.Ordinal);

    public override TEnum Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String &&
            reader.GetString() is { } name &&
            Values.TryGetValue(name, out var value))
        {
            return value;
        }

        throw new JsonException("Значение должно быть одной из строк, предусмотренных контрактом.");
    }

    public override void Write(Utf8JsonWriter writer, TEnum value, JsonSerializerOptions options) =>
        writer.WriteStringValue(Names[value]);
}
