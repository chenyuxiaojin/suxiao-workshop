#!/bin/zsh
cd -- "${0:A:h}"
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:/Library/Frameworks/Python.framework/Versions/3.13/bin"
if command -v python3 >/dev/null 2>&1; then
  python3 server.py
  result=$?
  if [ "$result" -ne 0 ]; then
    read "?按回车关闭此窗口。"
  fi
else
  print "未找到 Python 3，正在直接打开离线网页。草稿会保存在此打开方式对应的浏览器空间中。"
  open dist/index.html
fi
