using System;
using System.IO;
using System.Text;

namespace TideMusic.Windows
{
    internal static class NativeLog
    {
        public static string[] CandidatePaths()
        {
            var list = new System.Collections.Generic.List<string>();
            try
            {
                var env = Environment.GetEnvironmentVariable("LOCALAPPDATA");
                if (!string.IsNullOrWhiteSpace(env))
                    list.Add(Path.Combine(env, "TideMusic", "logs", "native.log"));
            }
            catch { }
            try
            {
                list.Add(Path.Combine(AppContext.BaseDirectory, "native.log"));
            }
            catch { }
            try
            {
                list.Add(Path.Combine(Environment.CurrentDirectory, "native.log"));
            }
            catch { }
            return list.ToArray();
        }

        public static void Write(string area, string message)
        {
            var line = "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + "] " + area + ": " + message + "\r\n";
            try { Console.Error.WriteLine(line.TrimEnd()); } catch { }
            foreach (var path in CandidatePaths())
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    File.AppendAllText(path, line, Encoding.UTF8);
                }
                catch (Exception ex)
                {
                    try { Console.Error.WriteLine("log write failed " + path + " :: " + ex.Message); } catch { }
                }
            }
        }

        public static void Exception(string area, Exception ex)
        {
            Write(area, ex == null ? "null" : ex.ToString());
        }
    }
}
