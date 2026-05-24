Output demo.gif

Set FontSize 14
Set Width 1200
Set Height 600
Set PlaybackSpeed 1

Type "cd /home/filip/Projects/FormFiller"
Enter
Sleep 300ms

Type "SUBMISSIONS=5 SUBMIT_FORM=true bun start"
Enter

# Wait for Chromium to launch and parse the form structure
Sleep 9s

# Submissions are running — watch progress bars fill
Sleep 4s

# All done — navigate between submissions
Down
Sleep 600ms
Down
Sleep 600ms
Down
Sleep 600ms

# Scroll the answer list up
Type "["
Sleep 250ms
Type "["
Sleep 250ms
Type "["
Sleep 250ms
Type "["
Sleep 250ms
Type "["
Sleep 800ms

# Scroll back to bottom
Type "]"
Sleep 250ms
Type "]"
Sleep 250ms
Type "]"
Sleep 250ms
Type "]"
Sleep 250ms
Type "]"
Sleep 800ms

# Navigate to another submission
Down
Sleep 600ms
Down
Sleep 600ms

# Export answers
Type "s"
Sleep 2500ms

# Quit
Type "q"
Sleep 300ms
