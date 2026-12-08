# Rebuilds the Ankit Desk APK - a Trusted Web Activity around the live site.
#   powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
# Change the address, name or version in twa-manifest.json first; the APK is only a shell around the site.
$ErrorActionPreference = "Stop"
$bw = "$env:USERPROFILE\.bubblewrap"
$proj = $PSScriptRoot
$env:JAVA_HOME = "$bw\jdk"
$env:ANDROID_HOME = "$bw\android_sdk"
$env:Path = "$proj;$bw\jdk\bin;$env:Path"            # Bubblewrap calls gradlew.bat by bare name
Remove-Item Env:\NoDefaultCurrentDirectoryInExePath -ErrorAction SilentlyContinue
$env:BUBBLEWRAP_KEYSTORE_PASSWORD = "ankitdesk"      # sideload key - make a fresh one before the Play Store
$env:BUBBLEWRAP_KEY_PASSWORD = "ankitdesk"
Set-Location $proj

npx --yes @bubblewrap/cli@latest update --skipVersionUpgrade

# update rewrites the wrapper to fetch Gradle over the network, which times out on a slow line.
# Use the copy already on disk when there is one.
$zip = "$bw\dl\gradle-8.11.1-bin.zip"
if (Test-Path $zip) {
  $p = "gradle\wrapper\gradle-wrapper.properties"
  # .Replace, not -replace: the latter reads its first argument as a regex and a lone \ is not one.
  (Get-Content $p) -replace '^distributionUrl=.*$', ("distributionUrl=file:///" + $zip.Replace('\', '/')) `
                   -replace '^networkTimeout=.*$', 'networkTimeout=120000' | Set-Content $p -Encoding ascii
}

cmd /c "echo Y| npx --yes @bubblewrap/cli@latest build --skipPwaValidation"
Get-ChildItem "$proj\*.apk", "$proj\*.aab" | Select-Object Name, Length, LastWriteTime
