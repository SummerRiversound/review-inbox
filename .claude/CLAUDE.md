# review-inbox

- Run the Paseo plugin tests with `npm test` in `paseo/`, not `npx tsx --test` directly: the script passes `--test-force-exit`, so a test file that leaves a handle open cannot keep the run alive after every test has finished.
