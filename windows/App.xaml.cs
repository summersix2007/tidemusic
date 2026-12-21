using System;
using System.Threading;
using System.Windows;

namespace TideMusic.Windows
{
    public partial class App : Application
    {
        public static AppController Controller { get; private set; }
        private Mutex _instanceMutex;
        private EventWaitHandle _showEvent;
        private const string MutexName = "Local\\TideMusic.Native.Instance";
        private const string ShowEventName = "Local\\TideMusic.Native.ShowMain";

        protected override void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);
            NativeLog.Write("App.OnStartup", "begin");
            DispatcherUnhandledException += (s, ex) => NativeLog.Exception("DispatcherUnhandledException", ex.Exception);
            AppDomain.CurrentDomain.UnhandledException += (s, ex) =>
                NativeLog.Write("AppDomainUnhandledException", ex.ExceptionObject == null ? "null" : ex.ExceptionObject.ToString());
            ShutdownMode = ShutdownMode.OnExplicitShutdown;

            var createdNew = true;
            try { _instanceMutex = new Mutex(true, MutexName, out createdNew); }
            catch { createdNew = true; }
            if (!createdNew)
            {
                // Already running (probably minimised to tray): ask the first
                // instance to show its window, then exit this second process.
                try
                {
                    using var showExisting = EventWaitHandle.OpenExisting(ShowEventName);
                    showExisting.Set();
                }
                catch { }
                NativeLog.Write("App.OnStartup", "second instance -> signaled existing window");
                try { _instanceMutex.Dispose(); } catch { }
                _instanceMutex = null;
                Shutdown(0);
                return;
            }
            try
            {
                _showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ShowEventName);
                var showThread = new Thread(() =>
                {
                    while (true)
                    {
                        try { if (!_showEvent.WaitOne()) break; }
                        catch { break; }
                        try { Dispatcher.BeginInvoke(new Action(() => Controller?.ShowMain())); }
                        catch { }
                    }
                });
                showThread.IsBackground = true;
                showThread.Name = "TideMusic.ShowExisting";
                showThread.Start();
            }
            catch { }

            try
            {
                Controller = new AppController();
                Controller.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show("听潮启动失败：\n" + ex.Message, "听潮 TideMusic",
                    MessageBoxButton.OK, MessageBoxImage.Error);
                Shutdown(1);
            }
        }

        protected override void OnExit(ExitEventArgs e)
        {
            try { Controller?.Dispose(); } catch { }
            try { _showEvent?.Dispose(); } catch { }
            try
            {
                if (_instanceMutex != null)
                {
                    _instanceMutex.ReleaseMutex();
                    _instanceMutex.Dispose();
                    _instanceMutex = null;
                }
            }
            catch { }
            base.OnExit(e);
        }
    }
}
