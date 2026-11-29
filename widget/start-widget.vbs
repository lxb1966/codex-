Option Explicit
Dim shell, scriptPath, command
Set shell = CreateObject("WScript.Shell")
scriptPath = Replace(WScript.ScriptFullName, "start-widget.vbs", "balance_widget.pyw")
command = "pythonw.exe " & Chr(34) & scriptPath & Chr(34)
shell.Run command, 0, False
Set shell = Nothing
