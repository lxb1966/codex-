Option Explicit
Dim shell, fso, scriptPath, configPath, pythonw, command, file
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptPath = Replace(WScript.ScriptFullName, "start-widget.vbs", "balance_widget.pyw")
configPath = Replace(WScript.ScriptFullName, "start-widget.vbs", "pythonw.path")
pythonw = ""
If fso.FileExists(configPath) Then
  Set file = fso.OpenTextFile(configPath, 1, False)
  If Not file.AtEndOfStream Then pythonw = Trim(file.ReadLine)
  file.Close
End If
If Len(pythonw) = 0 Then pythonw = shell.ExpandEnvironmentStrings("%CODEX_BALANCE_PYTHONW%")
If InStr(pythonw, "%CODEX_BALANCE_PYTHONW%") > 0 Or Len(pythonw) = 0 Then pythonw = "pythonw.exe"
shell.CurrentDirectory = fso.GetParentFolderName(scriptPath)
command = Chr(34) & pythonw & Chr(34) & " " & Chr(34) & scriptPath & Chr(34)
shell.Run command, 0, False
Set file = Nothing
Set fso = Nothing
Set shell = Nothing
